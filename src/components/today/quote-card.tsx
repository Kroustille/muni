import Link from "next/link";

import type { DailyQuote } from "@/application/today/daily-quote";
import { domainColor } from "@/components/list-type-visual";
import { Card } from "@/components/ui/Card";
import { t } from "@/i18n";

function sourceDetail(quote: DailyQuote): string | null {
  if (quote.page !== null)
    return t("detail.quotes.pageShort").replace("{page}", String(quote.page));
  return quote.context;
}

/**
 * « Une citation » (FR-046): one of the user's saved book or film quotes, the same all day,
 * in Newsreader italic (their words), with its source; tapping the source opens the item.
 */
export function QuoteCard({ quote }: { quote: DailyQuote | null }) {
  if (quote === null) return null;
  const detail = sourceDetail(quote);
  return (
    <Card
      as="section"
      data-testid="today-quote"
      aria-labelledby="today-quote-title"
      className="flex flex-col gap-3"
    >
      <h2 id="today-quote-title" className="surtitre">
        {t("today.quote.title")}
      </h2>
      <figure
        className="border-l-3 py-0.5 pl-3"
        style={{ borderColor: domainColor(quote.itemType) }}
      >
        <blockquote className="line-clamp-6 font-voice text-[1.0625rem] leading-[1.45] whitespace-pre-line">
          {t("today.quote.text").replace("{text}", quote.text.trim())}
        </blockquote>
        <figcaption className="mt-1.5 text-[0.8125rem] font-medium text-sourdine">
          <Link
            href={`/items/${quote.itemId}`}
            className="text-encre underline-offset-2 hover:underline"
          >
            {quote.itemTitle}
          </Link>
          {detail ? <span> · {detail}</span> : null}
        </figcaption>
      </figure>
    </Card>
  );
}
