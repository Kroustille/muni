import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";

import { createPostgresDatabase } from "@/adapters/postgres/db";

const connectionString =
  process.env.TEST_DATABASE_URL ?? "postgres://muni:muni@localhost:5432/muni_test";

describe("app pg pool type parsing", () => {
  const database = createPostgresDatabase(connectionString);

  afterAll(() => database.destroy());

  it("keeps date as YYYY-MM-DD text whatever the host time zone", async () => {
    const { rows } = await sql<{ day: unknown; ts: unknown }>`
      select '2026-11-08'::date as day, '2026-11-08T00:00:00Z'::timestamptz as ts
    `.execute(database.db);

    expect(rows[0].day).toBe("2026-11-08");
    // Timestamps keep node-postgres' default Date parsing.
    expect(rows[0].ts).toEqual(new Date("2026-11-08T00:00:00.000Z"));
  });
});
