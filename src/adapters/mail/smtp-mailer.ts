import nodemailer from "nodemailer";

import type { Mailer, SignInMail } from "../../application/ports/mailer";
import { formatSignInCode } from "../../domain/sign-in-code";

/** Kept in sync with `src/i18n/fr.json` (`mail.magicLink.*`); adapters cannot import i18n. */
const MAGIC_LINK_SUBJECT = "Ton code de connexion à Muni";
const MAGIC_LINK_CODE_INTRO = "Voici ton code de connexion à Muni :";
const MAGIC_LINK_CODE_HINT = "Tu peux saisir ce code dans l'application, ou ouvrir ce lien :";
const MAGIC_LINK_VALIDITY =
  "Le code et le lien sont valables 15 minutes et ne servent qu'une fois.";

export interface SmtpMailerOptions {
  host: string;
  port: number;
  from: string;
  user?: string;
  password?: string;
  /** Refuse to send unless the server upgrades the connection with STARTTLS. */
  requireTls?: boolean;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Code first and large (read it, type it in the app), then the link, then one calm line. */
function signInMessage({ link, code }: SignInMail): { text: string; html: string } {
  const grouped = formatSignInCode(code);
  const text = [MAGIC_LINK_CODE_INTRO, grouped, MAGIC_LINK_CODE_HINT, link, MAGIC_LINK_VALIDITY]
    .map((paragraph) => `${paragraph}\n`)
    .join("\n");
  const href = escapeHtml(link);
  const html = [
    `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#171a2f;font-size:16px;line-height:1.5;max-width:480px">`,
    `<p style="margin:0 0 8px">${escapeHtml(MAGIC_LINK_CODE_INTRO)}</p>`,
    `<p style="margin:0 0 24px;font-size:32px;font-weight:700;letter-spacing:2px;font-variant-numeric:tabular-nums">${grouped.replace(" ", "&nbsp;")}</p>`,
    `<p style="margin:0 0 8px">${escapeHtml(MAGIC_LINK_CODE_HINT)}</p>`,
    `<p style="margin:0 0 24px;word-break:break-all"><a href="${href}" style="color:#4c42d6">${href}</a></p>`,
    `<p style="margin:0;color:#67647d;font-size:14px">${escapeHtml(MAGIC_LINK_VALIDITY)}</p>`,
    `</div>`,
  ].join("");
  return { text, html };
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
      await transport.sendMail({
        from: options.from,
        to: email,
        subject: MAGIC_LINK_SUBJECT,
        ...signInMessage(mail),
      });
    },
  };
}
