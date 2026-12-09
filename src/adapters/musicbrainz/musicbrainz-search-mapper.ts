import type {
  MusicArtistSearchHit,
  MusicTrackSearchHit,
} from "@/application/ports/music-catalog-search";
import { rankMusicTrackSearchCandidates } from "@/domain/music-track-search-ranking";

import { formatArtistCredit } from "./format-artist-credit";

/** Fields read from `GET /ws/2/artist?query=…&fmt=json`. */
export type MbArtistSearchResponse = {
  artists?: {
    id?: string;
    name?: string;
    disambiguation?: string;
    score?: number;
  }[];
};

export type MbRelease = {
  title?: string;
  status?: string;
  date?: string;
  "release-group"?: { "primary-type"?: string; "secondary-types"?: string[] };
};

/** Fields read from `GET /ws/2/recording?query=…&fmt=json`. */
export type MbRecordingSearchResponse = {
  recordings?: {
    id?: string;
    title?: string;
    score?: number;
    "first-release-date"?: string;
    /** Each `joinphrase` follows its credit: "Daft Punk" + " feat. " + "Pharrell Williams". */
    "artist-credit"?: { name?: string; joinphrase?: string; artist?: { name?: string } }[];
    /** Every release the recording is on, in no useful order (compilations included). */
    releases?: MbRelease[];
  }[];
};

export function mapArtistSearchResponse(
  payload: MbArtistSearchResponse | null,
  limit: number,
): MusicArtistSearchHit[] {
  const hits: MusicArtistSearchHit[] = [];
  for (const artist of payload?.artists ?? []) {
    const name = artist.name?.trim();
    if (typeof artist.id !== "string" || !name) continue;
    const hit: MusicArtistSearchHit = { musicBrainzArtistId: artist.id, name };
    const disambiguation = artist.disambiguation?.trim();
    if (disambiguation) hit.disambiguation = disambiguation;
    hits.push(hit);
  }
  return hits.slice(0, limit);
}

function parseReleaseYear(firstReleaseDate?: string): number | undefined {
  if (firstReleaseDate === undefined || firstReleaseDate.length < 4) return undefined;
  const year = Number.parseInt(firstReleaseDate.slice(0, 4), 10);
  return Number.isFinite(year) ? year : undefined;
}

/** Lower is better: official studio album, then official single or EP, then other official. */
function releaseRank(release: MbRelease): number {
  if (release.status !== "Official") return 3;
  const group = release["release-group"];
  const plain = (group?.["secondary-types"] ?? []).length === 0;
  const type = group?.["primary-type"];
  if (plain && type === "Album") return 0;
  if (plain && (type === "Single" || type === "EP")) return 1;
  return 2;
}

/**
 * The album to prefill: the earliest official studio album the recording is on, else its single
 * or EP, rather than whichever compilation MusicBrainz happens to list first.
 */
export function pickAlbumTitle(releases: MbRelease[] | undefined): string | undefined {
  let best: { title: string; rank: number; date: string } | undefined;
  for (const release of releases ?? []) {
    const title = release.title?.trim();
    if (!title) continue;
    const rank = releaseRank(release);
    const date = release.date || "9999"; // undated releases last
    if (!best || rank < best.rank || (rank === best.rank && date < best.date)) {
      best = { title, rank, date };
    }
  }
  return best?.title;
}

export function mapRecordingSearchResponse(
  payload: MbRecordingSearchResponse | null,
  limit: number,
): MusicTrackSearchHit[] {
  const candidates = (payload?.recordings ?? []).flatMap((recording) => {
    const { id, title } = recording;
    if (typeof id !== "string" || typeof title !== "string") return [];
    return [
      {
        id,
        title: title.trim(),
        artist: formatArtistCredit(recording["artist-credit"]),
        score: recording.score ?? 0,
        releaseCount: recording.releases?.length ?? 0,
        releases: recording.releases,
        firstReleaseDate: recording["first-release-date"],
      },
    ];
  });

  return rankMusicTrackSearchCandidates(candidates, limit).map((candidate) => {
    const hit: MusicTrackSearchHit = {
      musicBrainzRecordingId: candidate.id,
      title: candidate.title,
      artist: candidate.artist,
    };
    const album = pickAlbumTitle(candidate.releases);
    if (album !== undefined) hit.album = album;
    const releaseYear = parseReleaseYear(candidate.firstReleaseDate);
    if (releaseYear !== undefined) hit.releaseYear = releaseYear;
    return hit;
  });
}
