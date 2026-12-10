import { randomUUID } from "node:crypto";
import { Kysely, PostgresDialect } from "kysely";
import { Migrator } from "kysely/migration";
import { Client, Pool } from "pg";
import { migrationProvider } from "../../db/migrations";
import { pgTypes } from "@/adapters/postgres/pg-types";

const DEFAULT_TEST_DATABASE_URL = "postgres://muni:muni@localhost:5432/muni_test";

export interface TestDatabase {
  // Untyped on purpose: the generated db-types.ts belongs to the adapters under test.
  db: Kysely<any>;
  schema: string;
  destroy(): Promise<void>;
  /**
   * Runs DDL on this schema outside `createTestDatabase` (a migration's `down` then `up`) under
   * the lock every migration takes: the migrator's introspection names each column of every
   * schema, and failed with `column "…" of relation "items" does not exist` on a column another
   * file dropped meanwhile.
   */
  underSchemaLock<T>(run: () => Promise<T>): Promise<T>;
}

/**
 * Creates a fresh PostgreSQL schema in the Compose test database (TEST_DATABASE_URL),
 * runs every migration inside it and returns a Kysely instance bound to it
 * through `search_path`. `destroy()` drops the schema.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const connectionString = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const schema = `test_${randomUUID().replaceAll("-", "")}`;

  const adminPool = new Pool({ connectionString, max: 1 });
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  await adminPool.end();

  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({
      pool: new Pool({
        connectionString,
        max: 1,
        options: `-c search_path=${schema}`,
        types: pgTypes,
      }),
    }),
  });

  const { error } = await withSchemaLock(connectionString, () =>
    new Migrator({
      db,
      provider: migrationProvider,
      migrationTableSchema: schema,
    }).migrateToLatest(),
  );
  if (error) {
    await dropSchema(db, connectionString, schema);
    throw error;
  }

  return {
    db: db as Kysely<any>,
    schema,
    destroy: () => dropSchema(db, connectionString, schema),
    underSchemaLock: (run) => withSchemaLock(connectionString, () => run()),
  };
}

async function dropSchema(
  db: Kysely<unknown>,
  connectionString: string,
  schema: string,
): Promise<void> {
  await db.destroy();
  await withSchemaLock(connectionString, async (client) => {
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  });
}

/**
 * Kysely's migrator introspects every schema of the database by name (`has_schema_privilege`,
 * `pg_get_serial_sequence`): a test file dropping its own schema at that moment made another
 * file's migration fail with `schema "test_…" does not exist` (the dropped one). Migrations and
 * drops therefore take the same advisory lock, shared by every test worker.
 */
const SCHEMA_LOCK_KEY = 4_710_241;

async function withSchemaLock<T>(
  connectionString: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [SCHEMA_LOCK_KEY]);
    return await run(client);
  } finally {
    // Ending the session releases the lock even if the unlock query fails.
    await client.query("SELECT pg_advisory_unlock($1)", [SCHEMA_LOCK_KEY]).catch(() => undefined);
    await client.end();
  }
}
