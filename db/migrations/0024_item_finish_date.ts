import { type Kysely, sql } from "kysely";

/**
 * « Terminé quand ? » (002 / 003): the day a book was read, and « Je ne sais plus » for books,
 * films and series. Additive and safe while the previous release still serves: both columns
 * have a default (null, false), the old code never names them, and the check accepts every row
 * it writes. The calendar day of a film stays in `watched_at`.
 */
const FINISH_DATE_CHECK = sql`
  (finished_on IS NULL OR type::text = 'book')
  AND (finished_on IS NULL OR finished_on >= DATE '1900-01-01')
  AND (finish_date_unknown = false OR type::text IN ('book', 'movie'))
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("items")
    .addColumn("finished_on", "date")
    .addColumn("finish_date_unknown", "boolean", (column) => column.notNull().defaultTo(false))
    .execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_finish_date", FINISH_DATE_CHECK)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable("items").dropConstraint("items_finish_date").execute();
  await db.schema
    .alterTable("items")
    .dropColumn("finish_date_unknown")
    .dropColumn("finished_on")
    .execute();
}
