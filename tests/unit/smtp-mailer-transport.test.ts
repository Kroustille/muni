import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.hoisted(() => vi.fn(async (_message: Record<string, string>) => undefined));
const createTransport = vi.hoisted(() =>
  vi.fn((_options: Record<string, unknown>) => ({ sendMail })),
);

vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { renderSignInEmail } from "../../src/adapters/mail/sign-in-email";
import { createSmtpMailer } from "../../src/adapters/mail/smtp-mailer";
import { signInEmailCopy } from "../../src/composition/sign-in-email-copy";
import { t } from "../../src/i18n";

const base = {
  host: "smtp.example.test",
  from: "Muni <no-reply@muni.local>",
  appUrl: "https://muni.example.test",
  copy: signInEmailCopy(),
};

function transportOptions(): Record<string, unknown> {
  return createTransport.mock.calls.at(-1)?.[0] ?? {};
}

describe("SMTP mailer sign-in message", () => {
  const link = "https://muni.example.test/auth/verify?token=abc123_-XYZ";

  async function sent(code = "042913"): Promise<Record<string, string>> {
    sendMail.mockClear();
    await createSmtpMailer({ ...base, port: 1025 }).sendMagicLink("ada@example.test", {
      link,
      code,
    });
    return sendMail.mock.calls[0]![0];
  }

  it("sends the French sign-in email to the recipient, from the configured sender", async () => {
    const message = await sent();
    const email = renderSignInEmail(
      { email: "ada@example.test", code: "042913", link, appUrl: base.appUrl },
      base.copy,
    );

    expect(message).toEqual({
      from: "Muni <no-reply@muni.local>",
      to: "ada@example.test",
      subject: t("mail.magicLink.subject"),
      text: email.text,
      html: email.html,
    });
  });

  it("puts the code on its own line, grouped by three, before the link (text part)", async () => {
    const lines = (await sent()).text.split("\n");

    expect(lines).toContain("042 913");
    expect(lines.indexOf("042 913")).toBeLessThan(lines.indexOf(link));
  });

  it("shows the code large in the HTML part, kept on one line, before the link", async () => {
    const { html } = await sent();

    expect(html).toMatch(/class="mu-code" style="[^"]*font-size:40px[^>]*>042&nbsp;913</);
    expect(html.indexOf("042&nbsp;913")).toBeLessThan(html.indexOf(`href="${link}"`));
  });

  it("serves the header icon from APP_URL", async () => {
    const { html } = await sent();

    expect(html).toContain('src="https://muni.example.test/icons/icon-192.png"');
  });

  it("escapes the link in the HTML part", async () => {
    sendMail.mockClear();
    await createSmtpMailer({ ...base, port: 1025 }).sendMagicLink("ada@example.test", {
      link: 'https://muni.example.test/auth/verify?token=a"b&c',
      code: "111111",
    });
    const { html } = sendMail.mock.calls[0]![0];

    expect(html).toContain('href="https://muni.example.test/auth/verify?token=a&quot;b&amp;c"');
    expect(html).not.toContain('a"b');
  });
});

describe("SMTP mailer transport security", () => {
  beforeEach(() => {
    createTransport.mockClear();
  });

  it("uses implicit TLS on port 465", () => {
    createSmtpMailer({ ...base, port: 465 });

    expect(transportOptions()).toMatchObject({ port: 465, secure: true });
  });

  it.each([25, 587, 1025])("upgrades with STARTTLS on port %i (no implicit TLS)", (port) => {
    createSmtpMailer({ ...base, port });

    expect(transportOptions()).toMatchObject({ port, secure: false });
  });

  it("requires STARTTLS when asked, so mail never leaves in clear text", () => {
    createSmtpMailer({ ...base, port: 587, requireTls: true });

    expect(transportOptions()).toMatchObject({ secure: false, requireTLS: true });
  });

  it("does not require TLS by default (local Mailpit has none)", () => {
    createSmtpMailer({ ...base, port: 1025 });

    expect(transportOptions().requireTLS).toBe(false);
  });
});
