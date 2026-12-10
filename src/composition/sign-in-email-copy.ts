import { t } from "@/i18n";

/**
 * French strings of the sign-in email (`mail.magicLink.*`), handed to the SMTP mailer because
 * adapters cannot import i18n. Its shape is `SignInEmailCopy` (src/adapters/mail/sign-in-email.ts),
 * checked structurally where server.ts passes it to the mailer.
 */
export function signInEmailCopy() {
  return {
    subject: t("mail.magicLink.subject"),
    preheader: t("mail.magicLink.preheader"),
    title: t("mail.magicLink.title"),
    codeIntro: t("mail.magicLink.codeIntro"),
    linkIntro: t("mail.magicLink.linkIntro"),
    button: t("mail.magicLink.button"),
    linkFallback: t("mail.magicLink.linkFallback"),
    validity: t("mail.magicLink.validity"),
    ignore: t("mail.magicLink.ignore"),
    sentTo: t("mail.magicLink.sentTo"),
  };
}
