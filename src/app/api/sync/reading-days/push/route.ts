import { z } from "zod";

import { isSameOriginRequest, resolveSessionUserId } from "@/app/api/_lib/auth-cookies";
import { getServerContainer } from "@/app/api/_lib/server-container";
import { validatePushReadingDays } from "@/application/server/reading-days-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";
import { timestampSchema } from "@/domain/memories-growth-shared";

const PUSH_MAX = 500;

const bodySchema = z.object({
  days: z.array(z.unknown()),
  started_at: timestampSchema.optional(),
});

/** 026: session and same-origin; 500 rows at most; one bad row rejects the batch (422). */
export async function POST(request: Request): Promise<Response> {
  const { appUrl, sessions, readingDaysSync } = getServerContainer();
  const userId = await resolveSessionUserId(request, sessions);
  if (userId === null) return new Response(null, { status: 401 });
  if (!isSameOriginRequest(request, appUrl)) return new Response(null, { status: 403 });

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return new Response(null, { status: 400 });

  if (parsed.data.days.length > PUSH_MAX) {
    return Response.json(
      { errors: [{ message: `batch exceeds ${PUSH_MAX} rows` }] },
      { status: 422 },
    );
  }

  try {
    const days = validatePushReadingDays(parsed.data.days);
    return Response.json(
      await readingDaysSync.push(userId, { days, started_at: parsed.data.started_at }),
    );
  } catch (error) {
    if (error instanceof SyncValidationError) {
      return Response.json({ errors: error.rowErrors }, { status: 422 });
    }
    throw error;
  }
}
