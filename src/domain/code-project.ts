import { z } from "zod";

import { safeExternalUrl } from "@/domain/external-url";
import { mergeLwwWire } from "@/domain/fitness/merge-lww";
import { createSnakeCodec, timestampSchema } from "@/domain/memories-growth-shared";

/**
 * A code project (020): a name, one optional web link, typed links to items, an archive flag and
 * soft delete. Nothing else (owner answer 1). « Dernière avancée » is derived from its progress.
 */

export const CODE_PROJECT_NAME_MAX = 100;
export const CODE_PROJECT_URL_MAX = 2048;
export const CODE_PROJECT_LINKS_MAX = 20;

/** Targets a project stores itself (research R11): items now, people and places with 017. */
export const codeProjectLinkKinds = ["item"] as const;
export type CodeProjectLinkKind = (typeof codeProjectLinkKinds)[number];

export const codeProjectLinkSchema = z.strictObject({
  kind: z.enum(codeProjectLinkKinds),
  id: z.uuid(),
});
export type CodeProjectLink = z.infer<typeof codeProjectLinkSchema>;

export type CodeProjectErrorCode =
  | "name_required"
  | "name_too_long"
  | "url_invalid"
  | "url_too_long"
  | "too_many_links"
  | "duplicate_link"
  | "invalid_link"
  | "not_found";

/** A write that cannot be saved; `code` maps to a French message in the UI. */
export class CodeProjectError extends Error {
  constructor(readonly code: CodeProjectErrorCode) {
    super(`code project: ${code}`);
    this.name = "CodeProjectError";
  }
}

export type CodeProject = {
  id: string;
  name: string;
  url: string | null;
  links: CodeProjectLink[];
  archivedAt: string | null;
  createdAt: string;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

const linkKey = (link: CodeProjectLink): string => `${link.kind}:${link.id}`;

function hasDuplicateLink(links: readonly CodeProjectLink[]): boolean {
  return new Set(links.map(linkKey)).size !== links.length;
}

/** Trimmed name, 1–100 characters. */
export function cleanCodeProjectName(raw: string): string {
  const name = raw.trim();
  if (name.length === 0) throw new CodeProjectError("name_required");
  if (name.length > CODE_PROJECT_NAME_MAX) throw new CodeProjectError("name_too_long");
  return name;
}

/** The trimmed web address (http or https, ≤ 2 048), or null when empty. Never fetched. */
export function cleanCodeProjectUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  if (trimmed === "") return null;
  if (trimmed.length > CODE_PROJECT_URL_MAX) throw new CodeProjectError("url_too_long");
  const safe = safeExternalUrl(trimmed);
  if (safe === null) throw new CodeProjectError("url_invalid");
  return safe;
}

/** Valid, deduplicated links (first occurrence kept); at most 20. */
export function cleanCodeProjectLinks(links: readonly CodeProjectLink[]): CodeProjectLink[] {
  const seen = new Set<string>();
  const kept: CodeProjectLink[] = [];
  for (const link of links) {
    if (!codeProjectLinkSchema.safeParse(link).success) {
      throw new CodeProjectError("invalid_link");
    }
    if (seen.has(linkKey(link))) continue;
    seen.add(linkKey(link));
    kept.push({ kind: link.kind, id: link.id });
  }
  if (kept.length > CODE_PROJECT_LINKS_MAX) throw new CodeProjectError("too_many_links");
  return kept;
}

function urlProblem(url: string | null): CodeProjectErrorCode | null {
  if (url === null) return null;
  if (url.length > CODE_PROJECT_URL_MAX) return "url_too_long";
  return safeExternalUrl(url) === url ? null : "url_invalid";
}

/** Cross-field rules of a stored project; the first broken one, or null. */
export function validateCodeProject(project: CodeProject): CodeProjectErrorCode | null {
  const name = project.name.trim();
  if (name.length === 0) return "name_required";
  if (name.length > CODE_PROJECT_NAME_MAX) return "name_too_long";
  const url = urlProblem(project.url);
  if (url !== null) return url;
  if (project.links.length > CODE_PROJECT_LINKS_MAX) return "too_many_links";
  if (project.links.some((link) => !codeProjectLinkSchema.safeParse(link).success)) {
    return "invalid_link";
  }
  return hasDuplicateLink(project.links) ? "duplicate_link" : null;
}

const linksSchema = z
  .array(codeProjectLinkSchema)
  .max(CODE_PROJECT_LINKS_MAX)
  .refine((links) => !hasDuplicateLink(links), { message: "duplicate link" });

const urlSchema = z
  .string()
  .max(CODE_PROJECT_URL_MAX)
  .refine((url) => safeExternalUrl(url) === url, { message: "invalid url" })
  .nullable();

export const codeProjectSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  url: z.string().nullable(),
  links: z.array(codeProjectLinkSchema),
  archivedAt: timestampSchema.nullable(),
  createdAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
});

/** Wire (and Postgres column) shape; strict, so a `user_id` key is refused. */
export const codeProjectWireSchema = z.strictObject({
  id: z.uuid(),
  name: z
    .string()
    .refine((name) => name.trim().length >= 1 && name.trim().length <= CODE_PROJECT_NAME_MAX, {
      message: "name length 1-100",
    }),
  url: urlSchema,
  links: linksSchema,
  archived_at: timestampSchema.nullable(),
  created_at: timestampSchema,
  deleted_at: timestampSchema.nullable(),
  fields_updated_at: z.record(z.string(), z.string()),
  server_updated_at: timestampSchema.nullable().optional(),
});
export type CodeProjectWire = z.infer<typeof codeProjectWireSchema>;

const codec = createSnakeCodec({
  archivedAt: "archived_at",
  createdAt: "created_at",
  deletedAt: "deleted_at",
});

export function codeProjectToWire(
  project: CodeProject,
  serverUpdatedAt: string | null = null,
): CodeProjectWire {
  return codec.toWire(project, serverUpdatedAt) as CodeProjectWire;
}

export function wireToCodeProject(wire: CodeProjectWire): CodeProject {
  return codeProjectSchema.parse(codec.fromWire(wire));
}

const MERGED_FIELDS = [
  "name",
  "url",
  "links",
  "archived_at",
  "deleted_at",
] as const satisfies readonly (keyof CodeProjectWire)[];

/** Per-field HLC LWW; `links` merges as one value (015 research R3). */
export function mergeCodeProject(local: CodeProjectWire, remote: CodeProjectWire): CodeProjectWire {
  return mergeLwwWire(local, remote, MERGED_FIELDS);
}
