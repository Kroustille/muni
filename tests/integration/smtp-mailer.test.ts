import { beforeEach, describe, expect, it } from "vitest";
import { createSmtpMailer } from "../../src/adapters/mail/smtp-mailer";
import { signInEmailCopy } from "../../src/composition/sign-in-email-copy";
import { t } from "../../src/i18n";

// Mailpit (docker compose service `mailpit`): SMTP on 1025, HTTP API on 8025.
const SMTP_HOST = process.env.SMTP_HOST || "localhost";
const SMTP_PORT = Number(process.env.SMTP_PORT || 1025);
const MAILPIT_API = process.env.MAILPIT_API_URL ?? "http://localhost:8025";
const FROM = "Muni <no-reply@muni.local>";
const OPTIONS = { from: FROM, appUrl: "http://localhost:3000", copy: signInEmailCopy() };
// One recipient per run: Mailpit is shared with parallel test runs, so never wipe it whole.
const RECIPIENT = `ada-${Date.now()}-${process.pid}@example.test`;
const RECIPIENT_SEARCH = `${MAILPIT_API}/api/v1/search?query=${encodeURIComponent(`to:"${RECIPIENT}"`)}`;

interface MailpitSummary {
  ID: string;
  Subject: string;
  From: { Name: string; Address: string };
  To: { Address: string }[];
}
interface MailpitMessage {
  Subject: string;
  Text: string;
  HTML: string;
}

async function clearInbox(): Promise<void> {
  await fetch(RECIPIENT_SEARCH, { method: "DELETE" });
}

async function listMessages(): Promise<MailpitSummary[]> {
  const res = await fetch(RECIPIENT_SEARCH);
  return ((await res.json()) as { messages: MailpitSummary[] }).messages;
}

async function readMessage(id: string): Promise<MailpitMessage> {
  const res = await fetch(`${MAILPIT_API}/api/v1/message/${id}`);
  return (await res.json()) as MailpitMessage;
}

describe("SMTP Mailer adapter (Mailpit)", () => {
  beforeEach(clearInbox);

  it("delivers the code and the magic link to the recipient in French", async () => {
    const mailer = createSmtpMailer({ ...OPTIONS, host: SMTP_HOST, port: SMTP_PORT });
    const link = "http://localhost:3000/auth/verify?token=abc123_-XYZ";

    await mailer.sendMagicLink(RECIPIENT, { link, code: "042913" });

    const messages = await listMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0]!.To.map((a) => a.Address)).toEqual([RECIPIENT]);
    expect(messages[0]!.From.Address).toBe("no-reply@muni.local");
    expect(messages[0]!.Subject).toBe(t("mail.magicLink.subject"));

    const message = await readMessage(messages[0]!.ID);
    const text = message.Text.replaceAll("\r\n", "\n");
    expect(text).toContain(`${t("mail.magicLink.codeIntro")}\n\n042 913\n`);
    expect(text).toContain(`${t("mail.magicLink.linkIntro")}\n${link}\n`);
    expect(text).toContain(t("mail.magicLink.validity"));
    expect(text).toContain(t("mail.magicLink.sentTo").replace("{email}", RECIPIENT));
    expect(message.HTML).toContain(">042&nbsp;913</span>");
    expect(message.HTML).toContain(`href="${link}"`);
    expect(message.HTML).toContain('src="http://localhost:3000/icons/icon-192.png"');
  });

  it("surfaces an SMTP failure by rejecting", async () => {
    const mailer = createSmtpMailer({ ...OPTIONS, host: "127.0.0.1", port: 1 });

    await expect(
      mailer.sendMagicLink(RECIPIENT, {
        link: "http://localhost:3000/auth/verify?token=x",
        code: "111111",
      }),
    ).rejects.toThrow();
  });
});
