import { z } from "zod";

import { isSameOriginRequest, resolveSessionUserId } from "@/app/api/_lib/auth-cookies";
import { getServerContainer } from "@/app/api/_lib/server-container";
import { validatePushCodeProjects } from "@/application/server/code-projects-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";

const PUSH_MAX = 500;

const bodySchema = z.object({
  projects: z.array(z.unknown()).optional(),
  progress: z.array(z.unknown()).optional(),
});

/** 020: session and same-origin; 500 rows at most; one bad row rejects the batch (422). */
export async function POST(request: Request): Promise<Response> {
  const { appUrl, sessions, codeProjectsSync } = getServerContainer();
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

  const total = (parsed.data.projects?.length ?? 0) + (parsed.data.progress?.length ?? 0);
  if (total > PUSH_MAX) {
    return Response.json(
      { errors: [{ message: `batch exceeds ${PUSH_MAX} rows` }] },
      { status: 422 },
    );
  }

  try {
    const validated = validatePushCodeProjects(parsed.data);
    return Response.json(await codeProjectsSync.push(userId, validated));
  } catch (error) {
    if (error instanceof SyncValidationError) {
      return Response.json({ errors: error.rowErrors }, { status: 422 });
    }
    throw error;
  }
}
