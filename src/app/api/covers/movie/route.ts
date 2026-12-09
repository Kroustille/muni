import { parseMovieCoverKey } from "@/domain/cover-key";

import { handleCoverRequest } from "../_lib/cover-route";

/** Film or series poster by Wikidata id or IMDb id (contracts/covers-api.md). */
export function GET(request: Request): Promise<Response> {
  return handleCoverRequest(request, parseMovieCoverKey);
}
