/** A catalog recording with the signals used to order track search results. */
export type MusicTrackSearchCandidate = {
  title: string;
  artist: string;
  /** Provider relevance, 0–100. */
  score: number;
  /** Releases the recording appears on: the original of a hit is on many, a cover on few. */
  releaseCount: number;
};

/** Same song for the user: case, accents, invisible characters, apostrophes and spacing do not matter. */
function songKey(title: string, artist: string): string {
  const fold = (text: string) =>
    text
      .normalize("NFKD")
      .replace(/[\p{M}\p{Cf}]/gu, "")
      .replace(/[’‘`´]/g, "'")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  return `${fold(title)}\u0000${fold(artist)}`;
}

/**
 * Orders track search results: relevance first, then the most released recording, so a famous
 * original beats the many covers sharing its exact title. Keeps one recording per song (title and
 * artist), drops entries without a title or an artist (a track needs both), then applies `limit`.
 */
export function rankMusicTrackSearchCandidates<T extends MusicTrackSearchCandidate>(
  candidates: readonly T[],
  limit: number,
): T[] {
  // Array#sort is stable: full ties keep the provider's order.
  const ranked = candidates
    .filter((candidate) => candidate.title.trim() !== "" && candidate.artist.trim() !== "")
    .sort((a, b) => b.score - a.score || b.releaseCount - a.releaseCount);

  const seen = new Set<string>();
  const result: T[] = [];
  for (const candidate of ranked) {
    if (result.length >= limit) break;
    const key = songKey(candidate.title, candidate.artist);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(candidate);
  }
  return result;
}
