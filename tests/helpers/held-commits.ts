import { Kysely, PostgresDialect } from "kysely";
import { Pool, type PoolClient } from "pg";

import { pgTypes } from "@/adapters/postgres/pg-types";
import type { DB } from "@/adapters/postgres/db-types";

const DEFAULT_TEST_DATABASE_URL = "postgres://muni:muni@localhost:5432/muni_test";

export type HeldCommits = {
  /** Resolves once a transaction that wrote rows waits right before its COMMIT. */
  reached: Promise<void>;
  /** Lets every waiting transaction commit, and the next ones too. */
  release(): void;
};

export type HoldableDatabase = {
  db: Kysely<DB>;
  /** From now on, transactions that wrote rows wait right before their COMMIT. */
  hold(): HeldCommits;
  /** Every write transaction's COMMIT waits this long (null: at once). */
  delayCommits(delayMs: (() => number) | null): void;
  /** SQL sent since the start, in order. */
  statements: string[];
  destroy(): Promise<void>;
};

const WRITES = /^\s*(insert|update|delete)\b/i;

/**
 * A pool on a test schema, as the app opens one, whose transactions can be stopped between their
 * last write and their COMMIT: the moment when rows have their server time and nobody sees them.
 */
export function createHoldableDatabase(schema: string): HoldableDatabase {
  const connectionString = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const pool = new Pool({ connectionString, options: `-c search_path=${schema}`, types: pgTypes });
  const statements: string[] = [];
  let gate: Promise<void> | null = null;
  let onReached: () => void = () => undefined;
  let delay: (() => number) | null = null;

  function holdable(client: PoolClient) {
    let wrote = false;
    return {
      async query(text: unknown, values?: readonly unknown[]) {
        const statement = typeof text === "string" ? text : "";
        statements.push(statement);
        if (WRITES.test(statement)) wrote = true;
        if (/^\s*commit\b/i.test(statement) && wrote) {
          if (gate !== null) {
            onReached();
            await gate;
          }
          if (delay !== null) {
            const ms = delay();
            await new Promise((resolve) => setTimeout(resolve, ms));
          }
        }
        return client.query(text as string, values as unknown[]);
      },
      release: () => client.release(),
    };
  }

  const db = new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: {
        connect: async () => holdable(await pool.connect()),
        end: () => pool.end(),
      } as never,
    }),
  });

  return {
    db,
    statements,
    hold() {
      let release!: () => void;
      const reached = new Promise<void>((resolve) => (onReached = resolve));
      gate = new Promise((resolve) => {
        release = () => {
          gate = null;
          resolve();
        };
      });
      return { reached, release };
    },
    delayCommits(next) {
      delay = next;
    },
    destroy: () => db.destroy(),
  };
}
