import nodemailer from "nodemailer";

import type { Mailer } from "../../application/ports/mailer";

/** Kept in sync with `src/i18n/fr.json` (`mail.magicLink.*`); adapters cannot import i18n. */
const MAGIC_LINK_SUBJECT = "Ton lien de connexion à Muni";
const MAGIC_LINK_INTRO =
  "Voici ton lien de connexion à Muni. Il est valable 15 minutes et ne peut servir qu'une fois.";

export interface SmtpMailerOptions {
  host: string;
  port: number;
  from: string;
  user?: string;
  password?: string;
  /** Refuse to send unless the server upgrades the connection with STARTTLS. */
  requireTls?: boolean;
}

export function createSmtpMailer(options: SmtpMailerOptions): Mailer {
  const transport = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    // Implicit TLS on 465 (SMTPS); other ports upgrade with STARTTLS when the server offers it.
    secure: options.port === 465,
    requireTLS: options.requireTls ?? false,
    auth:
      options.user !== undefined
        ? { user: options.user, pass: options.password ?? "" }
        : undefined,
  });

  return {
    async sendMagicLink(email, link) {
      const intro = MAGIC_LINK_INTRO;
      const subject = MAGIC_LINK_SUBJECT;
      await transport.sendMail({
        from: options.from,
        to: email,
        subject,
        text: `${intro}\n\n${link}`,
        html: `<p>${intro}</p><p><a href="${link}">${link}</a></p>`,
      });
    },
  };
}
