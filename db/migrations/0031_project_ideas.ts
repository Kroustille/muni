import { type Kysely, sql } from "kysely";

/**
 * 024 Idées de projet (plan § Item fields, § Migration): an idea may belong to a code project
 * (`project_id`), hold its place among the project's open ideas (`project_rank`) and carry its
 * realization day (`realized_on`). Three nullable columns, so existing rows stay null and no table
 * is rewritten. `project_id` has no foreign key: projects sync in another group (023), and an
 * idea whose project is gone reads as a free idea.
 *
 * The rule « on ideas only, with a valid rank » is its own check, `items_project_idea_fields`,
 * beside 0029's `items_type_fields` (as 0027's `items_idea_fields` and 0029's
 * `items_people_fields` are), so the big per-type check is not replaced. No index: the server never
 * queries ideas by project. Safe while the previous release serves: its writes never name the new
 * columns, and its push merge keeps the server's value for a field it sends no stamp for (024
 * release 1).
 */

const PROJECT_IDEA_FIELDS_CHECK = sql`
  (project_id IS NULL OR type::text = 'idea')
  AND (project_rank IS NULL OR type::text = 'idea')
  AND (realized_on IS NULL OR type::text = 'idea')
  AND (project_rank IS NULL OR project_rank ~ '^[0-9A-Za-z]{1,64}$')
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .alterTable("items")
    .addColumn("project_id", "uuid")
    .addColumn("project_rank", "text")
    .addColumn("realized_on", "date")
    .execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_project_idea_fields", PROJECT_IDEA_FIELDS_CHECK)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.alterTable("items").dropConstraint("items_project_idea_fields").execute();
  await db.schema
    .alterTable("items")
    .dropColumn("realized_on")
    .dropColumn("project_rank")
    .dropColumn("project_id")
    .execute();
}
