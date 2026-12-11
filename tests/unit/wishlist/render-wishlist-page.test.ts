import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { escapeHtml } from "@/app/envies/_lib/escape-html";
import { PUBLIC_STYLE, PUBLIC_STYLE_SHA256 } from "@/app/envies/_lib/public-style";
import {
  NOT_FOUND_HTML,
  renderWishlistPage,
  TOO_MANY_HTML,
} from "@/app/envies/_lib/render-wishlist-page";
import { shareSecurityHeaders } from "@/composition/security-headers";
import type { WishlistEntry } from "@/domain/wishlist";
import { t } from "@/i18n";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCde";

function entry(overrides: Partial<WishlistEntry> = {}): WishlistEntry {
  return {
    type: "book",
    title: "Veiller sur elle",
    author: "Jean-Baptiste Andrea",
    edition: { publisher: "L'Iconoclaste", year: 2023 },
    isbn: "9782378803759",
    cover: { isbn: "9782378803759", work: "OL123W" },
    ...overrides,
  };
}

const render = (entries: WishlistEntry[], hidden = 0, displayName = "Mes envies") =>
  renderWishlistPage({ token: TOKEN, displayName, entries, hidden });

/** Text of the first element matching `selector`-like `<tag ...>` in the page. */
function paragraphs(html: string): string[] {
  return [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((match) => match[1]);
}

const FORBIDDEN = [
  /<script/i,
  /<form/i,
  /<a[\s>]/i,
  /<link/i,
  /<[^>]*\sstyle=/i,
  /og:/i,
  /<[^>]*\son\w+=/i,
];

describe("public wishlist page renderer", () => {
  it("escapes every interpolated value (title, author, publisher, ISBN, display name)", () => {
    const html = render(
      [
        entry({
          title: `<script>alert("x")</script> & 'co'`,
          author: `"Bob" <b>gras</b>`,
          edition: { publisher: `<i>Éd.</i> & fils`, year: 1999 },
          isbn: `97820"><img src=x>`,
          cover: null,
        }),
      ],
      0,
      `<img src=x onerror=alert(1)> & "moi"`,
    );
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;co&#39;");
    expect(html).toContain("&quot;Bob&quot; &lt;b&gt;gras&lt;/b&gt;");
    expect(html).toContain("&lt;i&gt;Éd.&lt;/i&gt; &amp; fils");
    expect(html).toContain("97820&quot;&gt;&lt;img src=x&gt;");
    expect(html).toContain(
      "<title>&lt;img src=x onerror=alert(1)&gt; &amp; &quot;moi&quot;</title>",
    );
    expect(html).toContain("<h1>&lt;img src=x onerror=alert(1)&gt; &amp; &quot;moi&quot;</h1>");
    for (const pattern of FORBIDDEN) expect(html).not.toMatch(pattern);
    // The only <img> tags are cover images, and this entry has none.
    expect(html).not.toMatch(/<img/);
  });

  it("escapes the five HTML-significant characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
    expect(escapeHtml("Énigme · 2023")).toBe("Énigme · 2023");
  });

  it("holds no script, form, link, inline style, Open Graph tag, handler or external URL", () => {
    for (const html of [
      render([entry(), entry({ cover: null })], 2),
      NOT_FOUND_HTML,
      TOO_MANY_HTML,
    ]) {
      for (const pattern of FORBIDDEN) expect(html).not.toMatch(pattern);
      expect(html).not.toMatch(/https?:\/\//);
    }
  });

  it("is a French, unindexed, referrer-free document titled with the display name", () => {
    const html = render([entry()]);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow, noarchive">');
    expect(html).toContain('<meta name="referrer" content="no-referrer">');
    expect(html).toContain("<title>Mes envies</title>");
    expect(html).toContain(`<style>${PUBLIC_STYLE}</style>`);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it("renders one card per book: cover, title, author, edition and ISBN", () => {
    const html = render([entry(), entry({ title: "Sans couverture", cover: null })]);
    expect(html.match(/<li[\s>]/g)).toHaveLength(2);
    expect(html.match(/<h2[\s>]/g)).toHaveLength(2);
    expect(html).toContain(
      `<img src="/envies/${TOKEN}/cover?isbn=9782378803759&amp;work=OL123W&amp;size=s" alt="" width="56" height="84" loading="lazy">`,
    );
    expect(html).toContain("<h2>Veiller sur elle</h2>");
    const texts = paragraphs(html);
    expect(texts).toContain("Jean-Baptiste Andrea");
    expect(texts).toContain("L&#39;Iconoclaste · 2023");
    expect(texts).toContain("ISBN 9782378803759");
    // Exactly one image: the book without a cover key gets a CSS placeholder, no request.
    expect(html.match(/<img/g)).toHaveLength(1);
    expect(html).toMatch(/<div class="ph" aria-hidden="true"><\/div>/);
  });

  it("drops missing parts instead of leaving empty lines", () => {
    const html = render([
      entry({ author: null, edition: { publisher: null, year: 2001 }, isbn: null }),
      entry({ title: "Deux", edition: { publisher: "Folio", year: null } }),
      entry({ title: "Trois", edition: { publisher: null, year: null } }),
    ]);
    const texts = paragraphs(html);
    expect(texts).toContain("2001");
    expect(texts).toContain("Folio");
    expect(texts.filter((text) => text.trim() === "")).toEqual([]);
    expect(html).not.toContain("ISBN null");
    expect(html).not.toContain(" · null");
  });

  it.each([
    [0, "0 livre"],
    [1, "1 livre"],
    [2, "2 livres"],
  ])("counts %i book(s) as « %s »", (count, label) => {
    const html = render(Array.from({ length: count }, (_, index) => entry({ title: `L${index}` })));
    expect(paragraphs(html)[0]).toBe(`${label} · ${escapeHtml(t("wishlist.public.intro"))}`);
  });

  it("counts the hidden books and says how many more there are", () => {
    const html = render([entry(), entry({ title: "Deux" })], 3);
    expect(paragraphs(html)[0]).toMatch(/^5 livres · /);
    expect(paragraphs(html)).toContain("et 3 autres livres");
    expect(paragraphs(render([entry()], 1))).toContain("et 1 autre livre");
    expect(render([entry()], 0)).not.toContain("autre");
  });

  it("says the list is empty, without a list", () => {
    const html = render([]);
    expect(paragraphs(html)).toContain(escapeHtml(t("wishlist.public.empty")));
    expect(html).not.toContain("<ul");
    expect(paragraphs(html)).toContain(escapeHtml(t("wishlist.public.footer")));
  });

  it("ends with the footer line", () => {
    const html = render([entry()]);
    expect(paragraphs(html).at(-1)).toBe(escapeHtml(t("wishlist.public.footer")));
  });

  it("keeps the 404 and 429 documents constant and free of any token", () => {
    expect(NOT_FOUND_HTML).toContain("<title>Muni</title>");
    expect(NOT_FOUND_HTML).toContain(`<h1>${escapeHtml(t("wishlist.public.notFound"))}</h1>`);
    expect(NOT_FOUND_HTML).toContain(escapeHtml(t("wishlist.public.notFound.body")));
    expect(TOO_MANY_HTML).toContain("<title>Muni</title>");
    expect(TOO_MANY_HTML).toContain(`<h1>${escapeHtml(t("wishlist.public.tooMany"))}</h1>`);
    expect(NOT_FOUND_HTML).toContain(`<style>${PUBLIC_STYLE}</style>`);
    expect(TOO_MANY_HTML).toContain(`<style>${PUBLIC_STYLE}</style>`);
    expect(typeof NOT_FOUND_HTML).toBe("string");
  });

  it("pins the stylesheet hash the CSP allows", () => {
    const digest = createHash("sha256").update(PUBLIC_STYLE, "utf8").digest("base64");
    expect(PUBLIC_STYLE_SHA256).toBe(digest);
    const csp = Object.fromEntries(
      shareSecurityHeaders("page").map(({ key, value }) => [key, value]),
    )["Content-Security-Policy"];
    expect(csp).toContain(`style-src 'sha256-${digest}'`);
    // No byte of the stylesheet can close the <style> element early.
    expect(PUBLIC_STYLE).not.toMatch(/<\//);
  });

  it("stays small: 100 books under 60 KB", () => {
    const books = Array.from({ length: 100 }, (_, index) =>
      entry({
        title: `Un titre de longueur moyenne pour le livre numéro ${index}`,
        author: "Prénom Nom-Composé",
      }),
    );
    expect(new TextEncoder().encode(render(books)).length).toBeLessThan(60 * 1024);
  });
});
