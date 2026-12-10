import { beforeEach, describe, expect, it, vi } from "vitest";

const createTransport = vi.hoisted(() =>
  vi.fn((_options: Record<string, unknown>) => ({ sendMail: vi.fn() })),
);

vi.mock("nodemailer", () => ({ default: { createTransport } }));

import { createSmtpMailer } from "../../src/adapters/mail/smtp-mailer";

const base = { host: "smtp.example.test", from: "Muni <no-reply@muni.local>" };

function transportOptions(): Record<string, unknown> {
  return createTransport.mock.calls.at(-1)?.[0] ?? {};
}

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
