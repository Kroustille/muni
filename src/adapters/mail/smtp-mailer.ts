import nodemailer from "nodemailer";

import type { Mailer } from "../../application/ports/mailer";
import { renderSignInEmail, type SignInEmailCopy } from "./sign-in-email";

export interface SmtpMailerOptions {
  host: string;
  port: number;
  from: string;
  user?: string;
  password?: string;
  /** Refuse to send unless the server upgrades the connection with STARTTLS. */
  requireTls?: boolean;
  /** Public origin of the app (APP_URL): the email's header icon is served from it. */
  appUrl: string;
  /** French strings of the sign-in email (`mail.magicLink.*`). */
  copy: SignInEmailCopy;
}

export function createSmtpMailer(options: SmtpMailerOptions): Mailer {
  const transport = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    // Implicit TLS on 465 (SMTPS); other ports upgrade with STARTTLS when the server offers it.
    secure: options.port === 465,
    requireTLS: options.requireTls ?? false,
    auth:
      options.user !== undefined ? { user: options.user, pass: options.password ?? "" } : undefined,
  });

  return {
    async sendMagicLink(email, mail) {
      const { subject, text, html } = renderSignInEmail(
        { email, code: mail.code, link: mail.link, appUrl: options.appUrl },
        options.copy,
      );
      await transport.sendMail({ from: options.from, to: email, subject, text, html });
    },
  };
}
