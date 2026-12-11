import { type Kysely, sql } from "kysely";

/**
 * 021 Idées: the item type `idea` (its text in `notes`, three states) and the two resurfacing
 * days `resurfaced_on` and `snoozed_until`, allowed on ideas only.
 *
 * Additive and safe while the previous release still serves (research R18): the enum value is
 * only added (no idea row is written in this transaction), the two columns are nullable with no
 * default (no table rewrite), the old code never names them, and every row it writes satisfies
 * the replaced check, whose other branches are copied unchanged from 0011. Branches compare
 * `type::text`, so the check never casts the new enum literal within this transaction.
 *
 * `down` refuses to run while idea rows exist (the restored check would reject them). The enum
 * value stays: PostgreSQL cannot drop one.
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

/** The check of 0011, unchanged: what `down` restores. */
const PREVIOUS_CHECK_FROM_0011 = sql`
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
      ELSE false
    END
  )
`;

const IDEA_FIELDS_CHECK = sql`
  (resurfaced_on IS NULL OR type::text = 'idea')
  AND (snoozed_until IS NULL OR type::text = 'idea')
  AND (resurfaced_on IS NULL OR resurfaced_on >= DATE '1900-01-01')
  AND (snoozed_until IS NULL OR snoozed_until >= DATE '1900-01-01')
`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TYPE item_type ADD VALUE IF NOT EXISTS 'idea'`.execute(db);

  await db.schema
    .alterTable("items")
    .addColumn("resurfaced_on", "date")
    .addColumn("snoozed_until", "date")
    .execute();

  await db.schema.alterTable("items").dropConstraint("items_type_fields").execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_type_fields", ITEM_TYPE_FIELDS_CHECK)
    .execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_idea_fields", IDEA_FIELDS_CHECK)
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  const ideas = await sql<{ id: string }>`
    SELECT id FROM items WHERE type::text = 'idea' LIMIT 1
  `.execute(db);
  if (ideas.rows.length > 0) {
    throw new Error("0028_idea_items down: idea rows exist; roll forward instead (research R16)");
  }

  await db.schema.alterTable("items").dropConstraint("items_idea_fields").execute();
  await db.schema.alterTable("items").dropConstraint("items_type_fields").execute();
  await db.schema
    .alterTable("items")
    .addCheckConstraint("items_type_fields", PREVIOUS_CHECK_FROM_0011)
    .execute();
  await db.schema
    .alterTable("items")
    .dropColumn("snoozed_until")
    .dropColumn("resurfaced_on")
    .execute();
}
