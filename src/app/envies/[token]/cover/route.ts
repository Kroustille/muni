import { getServerContainer } from "@/app/api/_lib/server-container";
import {
  imageResponse,
  logShareRouteError,
  methodNotAllowedResponse,
  notFoundResponse,
  providerErrorResponse,
  serverErrorResponse,
  tooManyResponse,
} from "@/app/envies/_lib/share-responses";
import { shareClientBucket } from "@/application/server/wishlist-share-limits";
import { parseBookCoverKey } from "@/domain/cover-key";

/**
 * Covers of the public wishlist page (018 research R14): only the cover of a book currently on
 * that list, resolved through the server cache on the share's own miss budget, so the page never
 * becomes an open cover proxy and never spends the owner's budget.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  let token = "";
  try {
    const { wishlistShare, wishlistShareLimits, trustProxy } = getServerContainer();
    const bucket = shareClientBucket(trustProxy, request.headers.get("x-forwarded-for"));
    if (!wishlistShareLimits.cover.tryConsume(bucket)) return tooManyResponse("image");

    token = (await context.params).token;
    const key = parseBookCoverKey(new URL(request.url).searchParams);
    if (key === null) return notFoundResponse("image");
    const result = await wishlistShare.resolvePublicCover(token, key);
    if (result === null) return notFoundResponse("image");
    switch (result.status) {
      case "ok":
        return imageResponse(result.bytes, result.contentType);
      case "none":
        return notFoundResponse("image");
      case "rate_limited":
        return tooManyResponse("image");
      case "provider_error":
        return providerErrorResponse();
    }
  } catch (error) {
    logShareRouteError(error, token);
    return serverErrorResponse("image");
  }
}

const notAllowed = async () => methodNotAllowedResponse("image");
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
