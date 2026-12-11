import { sql, type Kysely } from "kysely";

import type { WishlistReader } from "../../application/ports/wishlist-reader";
import type { WishlistSource } from "../../domain/wishlist";
import type { DB } from "./db-types";

/**
 * Sources of the public wishlist page (018 research R18): an explicit column list — exactly the
 * `WishlistSource` fields — never `selectAll`, so no private field can ever reach the projection.
 */
export function createPostgresWishlistReader(db: Kysely<DB>): WishlistReader {
  return {
    async listForShare(userId, types, limit) {
      if (types.length === 0 || limit <= 0) return { sources: [], total: 0 };
      const rows = await db
        .selectFrom("items")
        .select([
          "type",
          "title",
          "author",
          "publisher",
          "publication_year",
          "isbn",
          "work_id",
          // Window functions run before LIMIT: the count of every matching item.
          sql<string>`count(*) over ()`.as("total"),
        ])
        .where("user_id", "=", userId)
        .where("not_owned", "=", true)
        .where("deleted_at", "is", null)
        .where("type", "in", [...types])
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      const sources: WishlistSource[] = rows.map((row) => ({
        type: row.type,
        title: row.title,
        author: row.author,
        publisher: row.publisher,
        publicationYear: row.publication_year,
        isbn: row.isbn,
        workId: row.work_id,
      }));
      return { sources, total: rows.length === 0 ? 0 : Number(rows[0].total) };
    },
  };
}
