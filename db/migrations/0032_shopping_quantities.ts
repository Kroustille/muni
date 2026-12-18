import { type Kysely, sql } from "kysely";

/**
 * 025 Quantités dans les courses (plan § Migration): a shopping line's quantity as a number in
 * integer hundredths (`quantity_hundredths`, plan D1), a unit (`quantity_unit`, D2) and a précision
 * (`quantity_note`). Three nullable columns, so existing rows stay null and no table is rewritten.
 * The pre-025 `quantity` text stays, written in step by every 025 write (D4), and pre-025 rows are
 * read from it on the devices: no backfill (D6), no index.
 *
 * The rule « on shopping lines only, in bounds, number and unit both or none » is its own check,
 * `items_shopping_quantity_fields`, beside 0029's `items_type_fields` (as 0031's
 * `items_project_idea_fields` is). Safe while the previous release serves: its writes never name
 * the new columns, and its push merge keeps the server's value for a field it sends no stamp for.
 */

const SHOPPING_QUANTITY_FIELDS_CHECK = sql`
  (quantity_hundredths IS NULL OR type::text = 'shopping')
  AND (quantity_unit IS NULL OR type::text = 'shopping')
  AND (quantity_note IS NULL OR type::text = 'shopping')
  AND (quantity_hundredths IS NULL OR quantity_hundredths BETWEEN 1 AND 999900)
  AND (quantity_unit IS NULL OR quantity_unit IN ('piece', 'g', 'kg', 'ml', 'cl', 'l'))
  AND ((quantity_hundredths IS NULL) = (quantity_unit IS NULL))
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("items")
    .addColumn("quantity_hundredths", "integer")
    .addColumn("quantity_unit", "text")
    .addColumn("quantity_note", "text")
    .execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_shopping_quantity_fields", SHOPPING_QUANTITY_FIELDS_CHECK)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable("items").dropConstraint("items_shopping_quantity_fields").execute();
  await db.schema
    .alterTable("items")
    .dropColumn("quantity_note")
    .dropColumn("quantity_unit")
    .dropColumn("quantity_hundredths")
    .execute();
}
