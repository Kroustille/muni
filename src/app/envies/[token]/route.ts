import { getServerContainer } from "@/app/api/_lib/server-container";
import { renderWishlistPage } from "@/app/envies/_lib/render-wishlist-page";
import {
  htmlResponse,
  logShareRouteError,
  methodNotAllowedResponse,
  notFoundResponse,
  serverErrorResponse,
  tooManyResponse,
} from "@/app/envies/_lib/share-responses";
import { shareClientBucket } from "@/application/server/wishlist-share-limits";

/**
 * The public wishlist page (018): a script-free Route Handler, so no Next runtime loads and no
 * service worker registers on a visitor's device. Order of checks: rate limit, then (in the
 * service) sharing enabled, token format, hash lookup, recomputation under the current secret
 * and expiry — any failure is the same 404. Cookies are never read; the path is never logged.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  let token = "";
  try {
    const { wishlistShare, wishlistShareLimits, trustProxy } = getServerContainer();
    const bucket = shareClientBucket(trustProxy, request.headers.get("x-forwarded-for"));
    if (!wishlistShareLimits.page.tryConsume(bucket)) return tooManyResponse("page");

    token = (await context.params).token;
    const page = await wishlistShare.resolvePublic(token);
    if (page === null) return notFoundResponse("page");
    const html = renderWishlistPage({
      token,
      displayName: page.displayName,
      entries: page.entries,
      hidden: page.hidden,
    });
    return htmlResponse(html, 200);
  } catch (error) {
    logShareRouteError(error, token);
    return serverErrorResponse("page");
  }
}

const notAllowed = async () => methodNotAllowedResponse("page");
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE };
