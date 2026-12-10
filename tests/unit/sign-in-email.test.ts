import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  renderSignInEmail,
  SIGN_IN_EMAIL_PALETTE,
  type SignInEmailInput,
} from "../../src/adapters/mail/sign-in-email";
import { signInEmailCopy } from "../../src/composition/sign-in-email-copy";
import { t } from "../../src/i18n";

const copy = signInEmailCopy();
const link = "https://muni.example.test/auth/verify?token=abc123_-XYZ";
const input: SignInEmailInput = {
  email: "ada@example.test",
  code: "482913",
  link,
  appUrl: "https://muni.example.test",
};

function render(overrides: Partial<SignInEmailInput> = {}) {
  return renderSignInEmail({ ...input, ...overrides }, copy);
}

/** What an inbox shows as preview: the body's text, entities counted as one character each. */
function inboxPreview(html: string): string {
  const body = html.slice(html.indexOf("<body"));
  return body
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[#a-z0-9]+;/gi, "·")
    .replace(/\s+/g, " ")
    .trim();
}

function preheader(html: string): string {
  return html.match(/<div class="mu-preheader"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "";
}

/** Copy as the HTML part prints it: no-break spaces before « : ; ? ! » and before the last word. */
const htmlProse = (value: string) =>
  value
    .replaceAll("'", "&#39;")
    .replace(/ ([:?!;])/g, "&nbsp;$1")
    .replace(/ (?=[^ ]*$)/, "&nbsp;");

describe("sign-in email copy", () => {
  it("comes from the mail.magicLink keys of fr.json", () => {
    expect(copy).toEqual({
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
    });
    expect(copy.sentTo).toContain("{email}");
  });
});

describe("renderSignInEmail", () => {
  describe("subject and inbox preview", () => {
    it("uses the French subject, without the code", () => {
      const { subject } = render();

      expect(subject).toBe(t("mail.magicLink.subject"));
      expect(subject).not.toMatch(/\d/);
    });

    it("opens with a neutral hidden preheader, without the code", () => {
      const { html } = render();
      const hidden = preheader(html);

      expect(hidden.startsWith(htmlProse(copy.preheader))).toBe(true);
      expect(hidden).not.toContain("482");
      expect(hidden).not.toContain("913");
      expect(html).toMatch(/<div class="mu-preheader" style="[^"]*display:none/);
    });

    it("pads the preheader so previews never reach the code", () => {
      const preview = inboxPreview(render().html);

      expect(preview.indexOf("482")).toBeGreaterThan(200);
    });
  });

  describe("HTML part", () => {
    it("is a French, light-and-dark document with no script or remote stylesheet", () => {
      const { html } = render();

      expect(html.startsWith("<!doctype html>")).toBe(true);
      expect(html).toContain('<html lang="fr"');
      expect(html).toContain('<meta name="color-scheme" content="light dark">');
      expect(html).toContain('<meta name="supported-color-schemes" content="light dark">');
      expect(html).toMatch(/@media \(prefers-color-scheme: ?dark\)/);
      expect(html).not.toMatch(/<script|<link|@import|@font-face/i);
    });

    it("loads nothing remote but the app icon, at an absolute URL, sized and rounded", () => {
      const { html } = render();
      const sources = [...html.matchAll(/\b(?:src|background)="([^"]+)"|url\(([^)]+)\)/g)].map(
        (match) => match[1] ?? match[2],
      );

      expect(sources).toEqual(["https://muni.example.test/icons/icon-192.png"]);
      expect(html).toMatch(
        /<img src="https:\/\/muni\.example\.test\/icons\/icon-192\.png" width="44" height="44" alt="Muni"[^>]* style="[^"]*border-radius:/,
      );
    });

    it("builds the icon URL from an APP_URL with a trailing slash", () => {
      const { html } = render({ appUrl: "https://muni.example.test/" });

      expect(html).toContain('src="https://muni.example.test/icons/icon-192.png"');
    });

    it("keeps the wordmark as text next to the icon, for blocked images", () => {
      const { html } = render();
      const header = html.slice(html.indexOf("<img"), html.indexOf("<h1"));

      expect(header).toMatch(/>Muni<\/td>/);
    });

    it("shows the title and the code grouped by three, as plain text in one element", () => {
      const { html } = render();

      expect(html).toMatch(new RegExp(`<h1[^>]*>${htmlProse(copy.title)}</h1>`));
      expect(html).toMatch(/<span class="mu-code" style="[^"]*">482&nbsp;913<\/span>/);
      expect(html).toMatch(/class="mu-code" style="[^"]*font-variant-numeric:tabular-nums/);
      expect(html.match(/482/g)).toHaveLength(1);
    });

    it("keeps a leading zero of the code", () => {
      expect(render({ code: "042913" }).html).toContain(">042&nbsp;913</span>");
    });

    it("offers the link as an aube button, then as a copyable fallback", () => {
      const { html } = render();
      const button = html.match(
        /<td[^>]*class="mu-btn"[^>]*bgcolor="#ff7a45"[^>]*>\s*<a href="([^"]+)"[^>]*>([^<]+)<\/a>/,
      );

      expect(button?.[1]).toBe(link);
      expect(button?.[2]).toBe(copy.button);
      expect(html).toContain(htmlProse(copy.linkFallback));
      expect(html).toMatch(
        new RegExp(
          `<a href="${link.replaceAll("?", "\\?")}"[^>]*word-break:break-all[^>]*>${link.replaceAll("?", "\\?")}</a>`,
        ),
      );
      expect(html.indexOf("482&nbsp;913")).toBeLessThan(html.indexOf(`href="${link}"`));
    });

    it("says what to do with the code, how long it lasts, and reassures", () => {
      const { html } = render();

      for (const line of [copy.codeIntro, copy.linkIntro, copy.validity, copy.ignore]) {
        expect(html).toContain(htmlProse(line));
      }
      expect(html).toContain(htmlProse(copy.sentTo).replace("{email}", "ada@example.test"));
    });

    it("never starts a line with French punctuation nor ends a paragraph on a lone word", () => {
      const { html } = render();

      expect(html).toContain(
        "Tu n&#39;as rien demandé&nbsp;? Ignore simplement ce message&nbsp;: personne ne peut se connecter sans ce&nbsp;code.",
      );
      expect(html).toContain("et ne servent qu&#39;une&nbsp;fois.");
    });

    it("escapes the link and the address", () => {
      const { html } = render({
        link: `https://muni.example.test/auth/verify?token=a"b&c<d>'e`,
        email: `<b>x</b>$&"@example.test`,
      });

      expect(html).toContain(
        'href="https://muni.example.test/auth/verify?token=a&quot;b&amp;c&lt;d&gt;&#39;e"',
      );
      expect(html).not.toContain('a"b');
      expect(html).not.toContain("<b>x</b>");
      expect(html).toContain("&lt;b&gt;x&lt;/b&gt;$&amp;&quot;@example.test");
    });

    it("stays far below Gmail's 102 KB clipping", () => {
      expect(Buffer.byteLength(render().html, "utf8")).toBeLessThan(20_000);
    });

    it("paints with the Aube tokens of globals.css, light and dark", () => {
      const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
      const block = (selector: string) =>
        css.slice(css.indexOf(selector), css.indexOf("}", css.indexOf(selector)));
      const token = (scope: string, name: string) =>
        block(scope).match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];

      for (const [scope, palette] of [
        [":root.light {", SIGN_IN_EMAIL_PALETTE.light],
        [":root.dark {", SIGN_IN_EMAIL_PALETTE.dark],
      ] as const) {
        for (const [name, value] of Object.entries(palette)) {
          expect(token(scope, name), `${scope} --${name}`).toBe(value);
        }
      }
    });
  });

  describe("text part", () => {
    it("reads top to bottom: title, code on its own line, link, validity, footer", () => {
      const { text } = render();

      expect(text).toBe(
        [
          copy.title,
          "",
          copy.codeIntro,
          "",
          "482 913",
          "",
          copy.linkIntro,
          link,
          "",
          copy.validity,
          "",
          copy.ignore,
          copy.sentTo.replace("{email}", "ada@example.test"),
          "",
        ].join("\n"),
      );
    });

    it("keeps the address verbatim", () => {
      const { text } = render({ email: "a$&b@example.test" });

      expect(text).toContain(copy.sentTo.replace("{email}", () => "a$&b@example.test"));
    });
  });
});
