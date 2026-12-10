import { formatSignInCode } from "../../domain/sign-in-code";

/**
 * Strings of the sign-in email: `mail.magicLink.*` in src/i18n/fr.json, handed over by the
 * composition (src/composition/sign-in-email-copy.ts) because adapters cannot import i18n.
 */
export interface SignInEmailCopy {
  readonly subject: string;
  /** Inbox preview line. Never the code: lock screens and notifications show it. */
  readonly preheader: string;
  readonly title: string;
  readonly codeIntro: string;
  readonly linkIntro: string;
  readonly button: string;
  readonly linkFallback: string;
  readonly validity: string;
  readonly ignore: string;
  /** Contains `{email}`, replaced by the recipient's address. */
  readonly sentTo: string;
}

export interface SignInEmailInput {
  /** Recipient, shown in the footer. */
  readonly email: string;
  /** Six digits. */
  readonly code: string;
  /** Absolute `/auth/verify?token=…` URL. */
  readonly link: string;
  /** Public origin of the app (APP_URL); the header icon is served from it. */
  readonly appUrl: string;
}

export interface SignInEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** The PWA icon (public/icons): the email's only remote resource. */
export const SIGN_IN_EMAIL_ICON_PATH = "/icons/icon-192.png";

/**
 * Aube tokens of src/app/globals.css (`:root.light`, `:root.dark`), written out because mail
 * clients ignore CSS variables. A unit test keeps them equal to globals.css.
 */
export const SIGN_IN_EMAIL_PALETTE = {
  light: {
    encre: "#171a2f",
    brume: "#f4f3f8",
    carte: "#ffffff",
    trait: "#e3e1ec",
    sourdine: "#67647d",
    aube: "#ff7a45",
    "sur-aube": "#1b1310",
    plume: "#4c42d6",
    "plume-pale": "#e7e5fb",
  },
  dark: {
    encre: "#eeedf6",
    brume: "#11121e",
    carte: "#1a1c2c",
    trait: "#2c2e43",
    sourdine: "#a3a0b9",
    aube: "#ff8e5e",
    "sur-aube": "#1b1310",
    plume: "#a69dff",
    "plume-pale": "#26244a",
  },
} as const;

/** Web fonts do not load in most mail clients: the app's families first, then system faces. */
const SYSTEM_FONTS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_TITLE = `Gabarito,${SYSTEM_FONTS}`;
const FONT_TEXT = `Figtree,${SYSTEM_FONTS}`;

/**
 * Invisible characters after the preheader: inbox previews otherwise read on into the body and
 * would show the code on a lock screen.
 */
const PREHEADER_FILLER = "&#847;&zwnj;&nbsp;".repeat(90);

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Escaped copy with no-break spaces: before « : ; ? ! », so they never start a line, and before
 * the last word, so no paragraph ends on a lone word.
 */
function prose(value: string): string {
  return escapeHtml(value)
    .replace(/ ([:;?!])/g, "&nbsp;$1")
    .replace(/ (?=[^ ]*$)/, "&nbsp;");
}

function withEmail(template: string, email: string): string {
  return template.replace("{email}", () => email);
}

/** Code on its own line (the e2e helpers read it there), then the link, then the footer. */
function renderText(input: SignInEmailInput, copy: SignInEmailCopy): string {
  return [
    copy.title,
    "",
    copy.codeIntro,
    "",
    formatSignInCode(input.code),
    "",
    copy.linkIntro,
    input.link,
    "",
    copy.validity,
    "",
    copy.ignore,
    withEmail(copy.sentTo, input.email),
    "",
  ].join("\n");
}

/**
 * Table layout with inline styles: Gmail, Outlook and Apple Mail all keep it. The `<style>`
 * blocks only add small-screen spacing and the dark palette (Apple Mail, iOS, Outlook apps).
 */
function renderHtml(input: SignInEmailInput, copy: SignInEmailCopy): string {
  const light = SIGN_IN_EMAIL_PALETTE.light;
  const dark = SIGN_IN_EMAIL_PALETTE.dark;
  const href = escapeHtml(input.link);
  const icon = escapeHtml(`${input.appUrl.replace(/\/+$/, "")}${SIGN_IN_EMAIL_ICON_PATH}`);
  const code = escapeHtml(formatSignInCode(input.code)).replace(" ", "&nbsp;");
  const sentTo = withEmail(prose(copy.sentTo), escapeHtml(input.email));
  const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
  const body = `font-family:${FONT_TEXT};font-size:16px;line-height:24px`;
  const small = `font-family:${FONT_TEXT};font-size:13px;line-height:20px`;

  return `<!doctype html>
<html lang="fr" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${prose(copy.subject)}</title>
<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
</style>
<style>
body{margin:0;padding:0;width:100%;-webkit-text-size-adjust:100%}
@media (max-width:600px){
.mu-outer{padding:20px 10px 32px!important}
.mu-card{padding:28px 20px 24px!important}
.mu-codebox{padding:18px 10px 18px 15px!important}
.mu-code{font-size:34px!important;line-height:40px!important;letter-spacing:5px!important}
}
@media (prefers-color-scheme: dark){
.mu-ground{background-color:${dark.brume}!important}
.mu-card{background-color:${dark.carte}!important;border-color:${dark.trait}!important}
.mu-ink,.mu-code{color:${dark.encre}!important}
.mu-muted{color:${dark.sourdine}!important}
.mu-codebox,.mu-icon{background-color:${dark["plume-pale"]}!important}
.mu-link{color:${dark.plume}!important}
.mu-btn{background-color:${dark.aube}!important}
.mu-rule{border-color:${dark.trait}!important}
}
</style>
<!--[if mso]><style>body,table,td,h1,p,a,span{font-family:'Segoe UI',Arial,sans-serif!important}</style><![endif]-->
</head>
<body class="mu-ground" style="margin:0;padding:0;background-color:${light.brume}">
<div class="mu-preheader" style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${light.brume}">${prose(copy.preheader)}${PREHEADER_FILLER}</div>
<table ${table} width="100%" class="mu-ground" bgcolor="${light.brume}" style="background-color:${light.brume}">
<tr><td align="center" class="mu-outer" style="padding:40px 16px 48px">
<!--[if mso]><table ${table} width="520" align="center"><tr><td><![endif]-->
<table ${table} width="100%" style="max-width:520px;margin:0 auto">
<tr><td class="mu-card" bgcolor="${light.carte}" style="background-color:${light.carte};border:1px solid ${light.trait};border-radius:16px;padding:36px 36px 28px">
<table ${table}><tr>
<td width="44" style="width:44px;vertical-align:middle"><img src="${icon}" width="44" height="44" alt="Muni" class="mu-icon" style="display:block;width:44px;height:44px;border:0;border-radius:12px;background-color:${light["plume-pale"]};color:${light.plume};font-family:${FONT_TITLE};font-size:12px;font-weight:700;line-height:44px;text-align:center"></td>
<td class="mu-ink" style="padding-left:12px;vertical-align:middle;font-family:${FONT_TITLE};font-size:22px;line-height:28px;font-weight:800;letter-spacing:-0.3px;color:${light.encre}">Muni</td>
</tr></table>
<h1 class="mu-ink" style="margin:32px 0 8px;font-family:${FONT_TITLE};font-size:26px;line-height:31px;font-weight:800;letter-spacing:-0.5px;color:${light.encre}">${prose(copy.title)}</h1>
<p class="mu-ink" style="margin:0 0 20px;${body};color:${light.encre}">${prose(copy.codeIntro)}</p>
<table ${table} width="100%"><tr>
<td align="center" class="mu-codebox" bgcolor="${light["plume-pale"]}" style="background-color:${light["plume-pale"]};border-radius:14px;padding:22px 12px 22px 20px"><span class="mu-code" style="font-family:${FONT_TITLE};font-size:40px;line-height:48px;font-weight:700;letter-spacing:8px;color:${light.encre};font-variant-numeric:tabular-nums;-webkit-user-select:all;user-select:all">${code}</span></td>
</tr></table>
<p class="mu-ink" style="margin:28px 0 12px;${body};color:${light.encre}">${prose(copy.linkIntro)}</p>
<table ${table} width="100%"><tr>
<td align="center" class="mu-btn" bgcolor="${light.aube}" style="background-color:${light.aube};border-radius:12px;mso-padding-alt:14px 24px"><a href="${href}" style="display:block;padding:14px 24px;font-family:${FONT_TEXT};font-size:16px;line-height:20px;font-weight:700;color:${light["sur-aube"]};text-decoration:none;text-align:center;border-radius:12px">${escapeHtml(copy.button)}</a></td>
</tr></table>
<p class="mu-muted" style="margin:16px 0 0;${small};color:${light.sourdine}">${prose(copy.linkFallback)}<br><a href="${href}" class="mu-link" style="color:${light.plume};text-decoration:underline;word-break:break-all">${href}</a></p>
<table ${table} width="100%"><tr><td class="mu-rule" style="padding-top:24px;border-bottom:1px solid ${light.trait};font-size:0;line-height:0">&nbsp;</td></tr></table>
<p class="mu-muted" style="margin:20px 0 0;font-family:${FONT_TEXT};font-size:14px;line-height:21px;color:${light.sourdine}">${prose(copy.validity)}</p>
</td></tr>
<tr><td align="center" style="padding:24px 16px 0">
<p class="mu-muted" style="margin:0 0 8px;${small};color:${light.sourdine}">${prose(copy.ignore)}</p>
<p class="mu-muted" style="margin:0;${small};color:${light.sourdine}">${sentTo}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>
`;
}

/** The sign-in email: code first and large, then a button for the link, then reassurance. */
export function renderSignInEmail(input: SignInEmailInput, copy: SignInEmailCopy): SignInEmail {
  return {
    subject: copy.subject,
    text: renderText(input, copy),
    html: renderHtml(input, copy),
  };
}
