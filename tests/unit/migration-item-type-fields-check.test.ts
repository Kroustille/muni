import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  IDEA_STATUSES,
  SHOPPING_QUANTITY_FIELDS,
  TYPE_SPECIFIC_FIELDS,
  itemFieldWireName,
} from "@/domain/item";
import { QUANTITY_MAX_HUNDREDTHS } from "@/domain/shopping/quantity";
import { QUANTITY_UNITS } from "@/domain/units";
import { BOOK_STATUSES } from "@/domain/item-book";
import { MOVIE_STATUSES } from "@/domain/item-movie";
import {
  IDEA_STATUSES_SQL,
  migrationBookStatusCheckSql,
  migrationMovieStatusCheckSql,
  migrationStatusInList,
} from "../../db/migrations/shared/item-type-status-sql";

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "../../db/migrations");
/** 017: the latest migration that replaces `items_type_fields` (a loan date with a person). */
const latestItemsMigration = readFileSync(join(migrationsDir, "0029_people_places.ts"), "utf8");
/** 021: the migration that adds the idea branch and `items_idea_fields`. */
const ideaMigration = readFileSync(join(migrationsDir, "0027_idea_items.ts"), "utf8");
/**
 * 024: the latest items check, `items_project_idea_fields`. It sits beside 0029's
 * `items_type_fields` (as 0027's `items_idea_fields` and 0029's `items_people_fields` do), so
 * the big check stays 0029's.
 */
const projectIdeasMigration = readFileSync(join(migrationsDir, "0031_project_ideas.ts"), "utf8");
/**
 * 025: the latest items check, `items_shopping_quantity_fields`, beside 0029's `items_type_fields`
 * (as 0031's is).
 */
const shoppingQuantitiesMigration = readFileSync(
  join(migrationsDir, "0032_shopping_quantities.ts"),
  "utf8",
);

/** The `WHEN 'idea' THEN …` branch of the latest check, up to the next WHEN or ELSE. */
function ideaBranch(sql: string): string {
  const match = /WHEN 'idea' THEN([\s\S]*?)(?:WHEN '|ELSE false)/u.exec(sql);
  return match?.[1] ?? "";
}

function statusesFromInClause(clause: string): Set<string> {
  return new Set([...clause.matchAll(/'([^']+)'/g)].map((match) => match[1]));
}

function statusInClausesFromMigration(sql: string): Set<string>[] {
  return [...sql.matchAll(/status IS NULL OR status IN \(([^)]+)\)/g)].map((match) =>
    statusesFromInClause(match[1]),
  );
}

function migrationCoversStatuses(sql: string, statuses: readonly string[]): boolean {
  const needed = new Set(statuses);
  return statusInClausesFromMigration(sql).some((clause) =>
    [...needed].every((status) => clause.has(status)),
  );
}

describe("ITEM_TYPE_FIELDS_CHECK status enums", () => {
  it("documents book statuses aligned with domain", () => {
    expect(migrationStatusInList([...BOOK_STATUSES])).toBe(
      "'to_read', 'reading', 'read', 'paused'",
    );
    expect(BOOK_STATUSES).toEqual(["to_read", "reading", "read", "paused"]);
    expect(migrationBookStatusCheckSql()).toContain("'to_read'");
  });

  it("documents movie statuses aligned with domain", () => {
    expect(migrationStatusInList(MOVIE_STATUSES)).toBe(
      "'to_watch', 'in_progress', 'paused', 'watched'",
    );
    expect(MOVIE_STATUSES).toEqual(["to_watch", "in_progress", "paused", "watched"]);
    expect(migrationMovieStatusCheckSql()).toContain("'in_progress'");
  });

  it("latest items migration CHECK includes full book and movie status sets", () => {
    expect(migrationCoversStatuses(latestItemsMigration, BOOK_STATUSES)).toBe(true);
    expect(migrationCoversStatuses(latestItemsMigration, MOVIE_STATUSES)).toBe(true);
  });

  it("latest items migration CHECK has valid CASE branch SQL (no glued tokens)", () => {
    expect(latestItemsMigration).not.toMatch(/THEN\n        AND /);
    expect(latestItemsMigration).not.toMatch(/\)[ \t]*WHEN '/);
  });

  it("documents idea statuses aligned with domain (021)", () => {
    expect(IDEA_STATUSES_SQL).toBe("'open', 'realized', 'archived'");
    expect(migrationStatusInList(IDEA_STATUSES)).toBe(IDEA_STATUSES_SQL);
    expect(migrationCoversStatuses(latestItemsMigration, IDEA_STATUSES)).toBe(true);
  });

  it("has an idea branch: non-blank notes, false checked, every other column null (021)", () => {
    const branch = ideaBranch(latestItemsMigration);
    expect(branch).toContain("notes IS NOT NULL");
    expect(branch).toContain("notes ~ '[^[:space:]]'");
    expect(branch).toContain("checked = false");
    expect(branch).toMatch(/status IS NULL OR status IN \('open', 'realized', 'archived'\)/u);
    const ideaColumns = ["notes", "status", "resurfaced_on", "snoozed_until"];
    // Kept off ideas by their own checks: items_recipe_source_fields (0015), items_finish_date
    // (0024), items_people_fields (0029); allowed on ideas only by items_project_idea_fields (0031);
    // on shopping lines only by items_shopping_quantity_fields (0032).
    const ownCheck = [
      "quantity_hundredths",
      "quantity_unit",
      "quantity_note",
      "project_id",
      "project_rank",
      "realized_on",
      "cookbook_id",
      "source_page",
      "finished_on",
      "recommended_by_person_id",
      "loaned_to_person_id",
      "links",
    ];
    for (const field of TYPE_SPECIFIC_FIELDS) {
      const column = itemFieldWireName(field);
      if (ideaColumns.includes(column) || ownCheck.includes(column)) continue;
      const quoted = column === "cast" ? '"cast"' : column;
      expect(branch, `${column} must be null for ideas`).toContain(`${quoted} IS NULL`);
    }
  });

  it("keeps the resurfacing dates null outside ideas (021 items_idea_fields)", () => {
    expect(ideaMigration).toContain("items_idea_fields");
    expect(ideaMigration).toContain("(resurfaced_on IS NULL OR type::text = 'idea')");
    expect(ideaMigration).toContain("(snoozed_until IS NULL OR type::text = 'idea')");
  });

  it("keeps people where their type holds them (017 items_people_fields)", () => {
    expect(latestItemsMigration).toContain("items_people_fields");
    expect(latestItemsMigration).toContain(
      "(recommended_by_person_id IS NULL OR type::text IN ('book', 'movie', 'music_artist', 'music_track'))",
    );
    expect(latestItemsMigration).toContain("(loaned_to_person_id IS NULL OR type::text = 'book')");
    expect(latestItemsMigration).toContain("type::text NOT IN ('shopping', 'idea')");
    expect(latestItemsMigration).toContain(
      "(loaned_at IS NULL OR loaned_to IS NOT NULL OR loaned_to_person_id IS NOT NULL)",
    );
  });

  it("keeps the project idea fields on ideas, with a valid rank (024 items_project_idea_fields)", () => {
    expect(projectIdeasMigration).toContain("items_project_idea_fields");
    for (const column of ["project_id", "project_rank", "realized_on"]) {
      expect(projectIdeasMigration).toContain(`(${column} IS NULL OR type::text = 'idea')`);
    }
    expect(projectIdeasMigration).toContain(
      "(project_rank IS NULL OR project_rank ~ '^[0-9A-Za-z]{1,64}$')",
    );
    for (const field of ["projectId", "projectRank", "realizedOn"] as const) {
      expect(TYPE_SPECIFIC_FIELDS).toContain(field);
      expect(projectIdeasMigration).toContain(itemFieldWireName(field));
    }
  });

  it("keeps the structured quantity on shopping lines, in bounds, both or none (025 items_shopping_quantity_fields)", () => {
    expect(shoppingQuantitiesMigration).toContain("items_shopping_quantity_fields");
    const columns = SHOPPING_QUANTITY_FIELDS.filter((field) => field !== "quantity").map((field) =>
      itemFieldWireName(field),
    );
    expect(columns).toEqual(["quantity_hundredths", "quantity_unit", "quantity_note"]);
    for (const column of columns) {
      expect(TYPE_SPECIFIC_FIELDS).toContain(SHOPPING_QUANTITY_FIELDS[columns.indexOf(column)]);
      expect(shoppingQuantitiesMigration).toContain(
        `(${column} IS NULL OR type::text = 'shopping')`,
      );
    }
    expect(shoppingQuantitiesMigration).toContain(
      `(quantity_hundredths IS NULL OR quantity_hundredths BETWEEN 1 AND ${QUANTITY_MAX_HUNDREDTHS})`,
    );
    expect(shoppingQuantitiesMigration).toContain(
      `(quantity_unit IS NULL OR quantity_unit IN (${QUANTITY_UNITS.map((unit) => `'${unit}'`).join(", ")}))`,
    );
    expect(shoppingQuantitiesMigration).toContain(
      "((quantity_hundredths IS NULL) = (quantity_unit IS NULL))",
    );
  });

  it("quotes reserved column name cast in CHECK SQL", () => {
    expect(latestItemsMigration).not.toMatch(/\bcast IS NULL/);
    expect(latestItemsMigration).toMatch(/"cast" IS NULL/);
  });
});
