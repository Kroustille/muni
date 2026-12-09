import { parseBookCoverKey } from "@/domain/cover-key";

import { handleCoverRequest } from "../_lib/cover-route";

/** Book cover by Open Library cover id, ISBN or work (contracts/covers-api.md). */
export function GET(request: Request): Promise<Response> {
  return handleCoverRequest(request, parseBookCoverKey);
}
