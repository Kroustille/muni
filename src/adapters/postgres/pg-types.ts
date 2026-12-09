import { types, type CustomTypesConfig } from "pg";

const keepAsText = (value: string): string => value;

/**
 * Type parsers for the `pg` pools behind Kysely (app and integration tests; the migration
 * runner in db/migrate.ts registers the same `date` parser).
 *
 * node-postgres turns a PostgreSQL `date` into a JS `Date` at *local* midnight, which
 * shifts the calendar day as soon as it is serialised in UTC on a host that is not on
 * UTC. A `date` has no time or zone, so it stays the `YYYY-MM-DD` text PostgreSQL sends
 * (matching `kysely-codegen --date-parser string`). Timestamps keep the default parsers.
 */
export const pgTypes: CustomTypesConfig = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === types.builtins.DATE
      ? keepAsText
      : types.getTypeParser(oid, format)) as CustomTypesConfig["getTypeParser"],
};
