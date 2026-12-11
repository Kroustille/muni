import { wishlistCoverKey, type WishlistEntry } from "@/domain/wishlist";
import { t, tPlural } from "@/i18n";

import { escapeHtml } from "./escape-html";
import { PUBLIC_STYLE } from "./public-style";

/**
 * The public wishlist page (018 contracts/wishlist-share-api.md § 200 document): a complete HTML
 * document with no script, form, link or inline style, every value escaped. The only URLs are
 * the same-origin cover images of the books listed.
 */

function documentStart(title: string): string {
  return [
    "<!doctype html>",
    '<html lang="fr">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow, noarchive">',
    '<meta name="referrer" content="no-referrer">',
    `<title>${escapeHtml(title)}</title>`,
    `<style>${PUBLIC_STYLE}</style>`,
    "</head>",
    "<body>",
    "<main>",
  ].join("\n");
}

const DOCUMENT_END = "\n</main>\n</body>\n</html>\n";

function shellDocument(heading: string, body: string | null): string {
  const lines = [`<h1>${escapeHtml(heading)}</h1>`];
  if (body !== null) lines.push(`<p>${escapeHtml(body)}</p>`);
  return `${documentStart(t("wishlist.public.brand"))}\n${lines.join("\n")}${DOCUMENT_END}`;
}

/** The uniform 404 (unknown, malformed, stopped, expired, invalidated, sharing off): constant. */
export const NOT_FOUND_HTML = shellDocument(
  t("wishlist.public.notFound"),
  t("wishlist.public.notFound.body"),
);

/** The page answer over the rate limit: constant. */
export const TOO_MANY_HTML = shellDocument(t("wishlist.public.tooMany"), null);

function coverMarkup(token: string, entry: WishlistEntry): string {
  const key = wishlistCoverKey(entry, "s");
  if (key === null) return '<div class="ph" aria-hidden="true"></div>';
  const params: [string, string | undefined][] = [
    ["isbn", key.isbn],
    ["work", key.work],
    ["size", key.size],
  ];
  const query = params
    .flatMap(([name, value]) =>
      value === undefined ? [] : [`${name}=${encodeURIComponent(value)}`],
    )
    .join("&");
  const src = `/envies/${encodeURIComponent(token)}/cover?${query}`;
  return `<img src="${escapeHtml(src)}" alt="" width="56" height="84" loading="lazy">`;
}

function card(token: string, entry: WishlistEntry): string {
  const lines = [`<h2>${escapeHtml(entry.title)}</h2>`];
  if (entry.author !== null) lines.push(`<p>${escapeHtml(entry.author)}</p>`);
  const edition = [entry.edition.publisher, entry.edition.year]
    .filter((part) => part !== null)
    .map((part) => escapeHtml(String(part)));
  if (edition.length > 0) lines.push(`<p class="ed">${edition.join(" · ")}</p>`);
  if (entry.isbn !== null) {
    const isbn = t("wishlist.public.isbn").replace("{isbn}", entry.isbn);
    lines.push(`<p class="isbn">${escapeHtml(isbn)}</p>`);
  }
  return `<li>${coverMarkup(token, entry)}<div>${lines.join("")}</div></li>`;
}

export type WishlistPageInput = {
  /** The presented token, already checked: it only builds the cover URLs. */
  token: string;
  displayName: string;
  entries: readonly WishlistEntry[];
  /** Books beyond the ones listed. */
  hidden: number;
};

export function renderWishlistPage({
  token,
  displayName,
  entries,
  hidden,
}: WishlistPageInput): string {
  const total = entries.length + hidden;
  const parts = [
    `<h1>${escapeHtml(displayName)}</h1>`,
    `<p>${escapeHtml(tPlural("wishlist.public.count", total))} · ${escapeHtml(t("wishlist.public.intro"))}</p>`,
  ];
  if (entries.length === 0) {
    parts.push(`<p>${escapeHtml(t("wishlist.public.empty"))}</p>`);
  } else {
    parts.push(`<ul>\n${entries.map((entry) => card(token, entry)).join("\n")}\n</ul>`);
  }
  if (hidden > 0) parts.push(`<p>${escapeHtml(tPlural("wishlist.public.more", hidden))}</p>`);
  parts.push(`<p class="foot">${escapeHtml(t("wishlist.public.footer"))}</p>`);
  return `${documentStart(displayName)}\n${parts.join("\n")}${DOCUMENT_END}`;
}
