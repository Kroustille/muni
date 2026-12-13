import { type Kysely, sql } from "kysely";

/**
 * 017 Personnes & lieux: the `person` and `place` tables, and on `items` the person who recommended
 * it (`recommended_by_person_id`), the person a book is lent to (`loaned_to_person_id`) and its
 * people and places (`links`).
 *
 * Additive and safe while the previous release still serves (research R16): two new tables, three
 * nullable columns with no default (no table rewrite) that the old code never names, and the
 * `items_type_fields` check replaced by a looser one. Its only change, in the book branch, lets a
 * loan date stand with a person instead of the legacy text; every row the old code writes satisfies
 * it. The legacy `recommended_by`, `loaned_to` and `souvenir.place` columns stay: older clients
 * may still write them and the client-side reconcile converts them (data-model § Migration).
 *
 * `down` refuses to run while a book is lent to a person without the legacy text (the restored
 * check would reject it).
 */

const ITEM_TYPE_FIELDS_CHECK = sql`
  (
    rating IS NULL
    OR (rating >= 1 AND rating <= 5)
  )
  AND char_length(btrim(title)) > 0
  AND (
    CASE type::text
      WHEN 'shopping' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND status IS NULL
        AND recommended_by IS NULL
        AND rating IS NULL
        AND notes IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'book' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND (status IS NULL OR status IN ('to_read', 'reading', 'read', 'paused'))
        AND (publication_year IS NULL OR (publication_year >= 1000 AND publication_year <= 2100))
        AND (page_count IS NULL OR page_count >= 1)
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
      
        AND (pages_read IS NULL OR pages_read >= 0)
        AND (loaned_at IS NULL OR loaned_to IS NOT NULL OR loaned_to_person_id IS NOT NULL)
      WHEN 'movie' THEN
        author IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND (status IS NULL OR status IN ('to_watch', 'in_progress', 'paused', 'watched'))
        AND isbn IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND (release_year IS NULL OR (release_year >= 1000 AND release_year <= 2100))
        AND (catalog_rating IS NULL OR (catalog_rating >= 0 AND catalog_rating <= 10))
        AND (media_kind IS NULL OR media_kind IN ('film', 'series'))
        AND (imdb_id IS NULL OR imdb_id ~ '^tt[0-9]+$')
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
      
        AND work_id IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
      WHEN 'recipe' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND status IS NULL
        AND recommended_by IS NULL
        AND rating IS NULL
        AND quantity IS NULL
        AND checked = false
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
      
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'music_artist' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND status IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_recording_id IS NULL
        AND (music_brainz_artist_id IS NULL OR music_brainz_artist_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
        AND (spotify_url IS NULL OR spotify_url ~* '^https://')
        AND (soundcloud_url IS NULL OR soundcloud_url ~* '^https://')
      
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'music_track' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND music_brainz_artist_id IS NULL
        AND char_length(btrim(artist)) > 0
        AND (status IS NULL OR status IN ('to_listen', 'listened'))
        AND (release_year IS NULL OR (release_year >= 1000 AND release_year <= 2100))
        AND (music_brainz_recording_id IS NULL OR music_brainz_recording_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
        AND (spotify_url IS NULL OR spotify_url ~* '^https://')
        AND (soundcloud_url IS NULL OR soundcloud_url ~* '^https://')
      
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'idea' THEN
        notes IS NOT NULL
        AND notes ~ '[^[:space:]]'
        AND (status IS NULL OR status IN ('open', 'realized', 'archived'))
        AND checked = false
        AND author IS NULL
        AND recommended_by IS NULL
        AND rating IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
        AND franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
        AND cooked_dates IS NULL
      ELSE false
    END
  )
`;

/** The check of 0027, unchanged: what `down` restores. */
const PREVIOUS_CHECK_FROM_0027 = sql`
  (
    rating IS NULL
    OR (rating >= 1 AND rating <= 5)
  )
  AND char_length(btrim(title)) > 0
  AND (
    CASE type::text
      WHEN 'shopping' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND status IS NULL
        AND recommended_by IS NULL
        AND rating IS NULL
        AND notes IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'book' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND (status IS NULL OR status IN ('to_read', 'reading', 'read', 'paused'))
        AND (publication_year IS NULL OR (publication_year >= 1000 AND publication_year <= 2100))
        AND (page_count IS NULL OR page_count >= 1)
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
      
        AND (pages_read IS NULL OR pages_read >= 0)
        AND (loaned_at IS NULL OR loaned_to IS NOT NULL)
      WHEN 'movie' THEN
        author IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND (status IS NULL OR status IN ('to_watch', 'in_progress', 'paused', 'watched'))
        AND isbn IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND (release_year IS NULL OR (release_year >= 1000 AND release_year <= 2100))
        AND (catalog_rating IS NULL OR (catalog_rating >= 0 AND catalog_rating <= 10))
        AND (media_kind IS NULL OR media_kind IN ('film', 'series'))
        AND (imdb_id IS NULL OR imdb_id ~ '^tt[0-9]+$')
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
      
        AND work_id IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
      WHEN 'recipe' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND status IS NULL
        AND recommended_by IS NULL
        AND rating IS NULL
        AND quantity IS NULL
        AND checked = false
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
      
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'music_artist' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND status IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_recording_id IS NULL
        AND (music_brainz_artist_id IS NULL OR music_brainz_artist_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
        AND (spotify_url IS NULL OR spotify_url ~* '^https://')
        AND (soundcloud_url IS NULL OR soundcloud_url ~* '^https://')
      
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'music_track' THEN
        franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND author IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND checked = false
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND imdb_id IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND music_brainz_artist_id IS NULL
        AND char_length(btrim(artist)) > 0
        AND (status IS NULL OR status IN ('to_listen', 'listened'))
        AND (release_year IS NULL OR (release_year >= 1000 AND release_year <= 2100))
        AND (music_brainz_recording_id IS NULL OR music_brainz_recording_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
        AND (spotify_url IS NULL OR spotify_url ~* '^https://')
        AND (soundcloud_url IS NULL OR soundcloud_url ~* '^https://')
      
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
      WHEN 'idea' THEN
        notes IS NOT NULL
        AND notes ~ '[^[:space:]]'
        AND (status IS NULL OR status IN ('open', 'realized', 'archived'))
        AND checked = false
        AND author IS NULL
        AND recommended_by IS NULL
        AND rating IS NULL
        AND quantity IS NULL
        AND ingredients IS NULL
        AND steps IS NULL
        AND isbn IS NULL
        AND synopsis IS NULL
        AND genres IS NULL
        AND publication_year IS NULL
        AND publisher IS NULL
        AND page_count IS NULL
        AND work_id IS NULL
        AND tags IS NULL
        AND series_name IS NULL
        AND series_position IS NULL
        AND pages_read IS NULL
        AND loaned_to IS NULL
        AND loaned_at IS NULL
        AND mood IS NULL
        AND pace IS NULL
        AND franchise_id IS NULL
        AND franchise_name IS NULL
        AND franchise_order IS NULL
        AND watched_at IS NULL
        AND episode_progress IS NULL
        AND next_episode_key IS NULL
        AND streaming_providers IS NULL
        AND director IS NULL
        AND "cast" IS NULL
        AND imdb_id IS NULL
        AND release_year IS NULL
        AND catalog_rating IS NULL
        AND media_kind IS NULL
        AND artist IS NULL
        AND album IS NULL
        AND music_brainz_artist_id IS NULL
        AND music_brainz_recording_id IS NULL
        AND spotify_url IS NULL
        AND soundcloud_url IS NULL
        AND cooked_dates IS NULL
      ELSE false
    END
  )
`;

const PEOPLE_FIELDS_CHECK = sql`
  (recommended_by_person_id IS NULL OR type::text IN ('book', 'movie', 'music_artist', 'music_track'))
  AND (loaned_to_person_id IS NULL OR type::text = 'book')
  AND (
    links IS NULL
    OR (
      jsonb_typeof(links) = 'array'
      AND jsonb_array_length(links) <= 20
      AND type::text NOT IN ('shopping', 'idea')
    )
  )
`;

async function createEntityTable(
  db: Kysely<unknown>,
  table: "person" | "place",
  nameMax: number,
): Promise<void> {
  await db.schema
    .createTable(table)
    .addColumn("user_id", "uuid", (col) => col.notNull().references("users.id").onDelete("cascade"))
    .addColumn("id", "uuid", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("note", "text")
    // Not a foreign key: the survivor may sync later, and the client resolves the pointer.
    .addColumn("merged_into_id", "uuid")
    .addColumn("created_at", "timestamptz", (col) => col.notNull())
    .addColumn("deleted_at", "timestamptz")
    .addColumn("fields_updated_at", "jsonb", (col) => col.notNull())
    .addColumn("server_updated_at", "timestamptz", (col) => col.notNull())
    .addPrimaryKeyConstraint(`${table}_pkey`, ["user_id", "id"])
    .addCheckConstraint(
      `${table}_name_length`,
      sql`char_length(btrim(name)) BETWEEN 1 AND ${sql.lit(nameMax)}`,
    )
    .addCheckConstraint(`${table}_note_length`, sql`note IS NULL OR char_length(note) <= 2000`)
    .addCheckConstraint(
      `${table}_merged_into_other`,
      sql`merged_into_id IS NULL OR merged_into_id <> id`,
    )
    .execute();
  await db.schema
    .createIndex(`${table}_user_server_updated_at_idx`)
    .on(table)
    .columns(["user_id", "server_updated_at"])
    .execute();
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await createEntityTable(db, "person", 100);
  await createEntityTable(db, "place", 120);

  await db.schema
    .alterTable("items")
    .addColumn("recommended_by_person_id", "uuid")
    .addColumn("loaned_to_person_id", "uuid")
    .addColumn("links", "jsonb")
    .execute();

  await db.schema.alterTable("items").dropConstraint("items_type_fields").execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_type_fields", ITEM_TYPE_FIELDS_CHECK)
    .execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_people_fields", PEOPLE_FIELDS_CHECK)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  const lent = await sql<{ id: string }>`
    SELECT id FROM items WHERE loaned_at IS NOT NULL AND loaned_to IS NULL LIMIT 1
  `.execute(db);
  if (lent.rows.length > 0) {
    throw new Error(
      "0030_people_places down: books lent to a person exist; roll forward instead (research R16)",
    );
  }

  await db.schema.alterTable("items").dropConstraint("items_people_fields").execute();
  await db.schema.alterTable("items").dropConstraint("items_type_fields").execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_type_fields", PREVIOUS_CHECK_FROM_0027)
    .execute();
  await db.schema
    .alterTable("items")
    .dropColumn("links")
    .dropColumn("loaned_to_person_id")
    .dropColumn("recommended_by_person_id")
    .execute();
  await db.schema.dropTable("place").execute();
  await db.schema.dropTable("person").execute();
}
