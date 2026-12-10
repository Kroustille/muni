import { resolveSessionUserId } from "@/app/api/_lib/auth-cookies";
import { parsePullQuery } from "@/app/api/_lib/pull-query";
import { getServerContainer } from "@/app/api/_lib/server-container";

export async function GET(request: Request): Promise<Response> {
  const { sessions, movieQuoteSync } = getServerContainer();

  const userId = await resolveSessionUserId(request, sessions);
  if (userId === null) {
    return new Response(null, { status: 401 });
  }

  const query = parsePullQuery(new URL(request.url), 500);
  if (query === null) return new Response(null, { status: 400 });

  const result = await movieQuoteSync.pull(userId, query.since, query.limit);
  return Response.json(result);
}
