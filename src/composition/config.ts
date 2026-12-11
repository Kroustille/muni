import { z } from "zod";

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === "" ? undefined : value));

const httpUrl = z.string().refine((value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}, "must be an http(s) URL");

const postgresUrl = z.string().refine((value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "postgres:" || protocol === "postgresql:";
  } catch {
    return false;
  }
}, "must be a PostgreSQL URL");

/** Unset or empty is false; anything other than 1/true/0/false fails fast. */
const envFlag = z
  .enum(["1", "true", "0", "false", ""])
  .optional()
  .transform((value) => value === "1" || value === "true");

/**
 * Comma-separated sign-up allowlist, trimmed, lowercased and de-duplicated. Unset or empty
 * means everyone may sign up (dev and e2e); each entry must be an email.
 */
const allowedEmails = z
  .string()
  .optional()
  .transform((value) => [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((entry) => entry.trim().toLowerCase())
        .filter((entry) => entry !== ""),
    ),
  ])
  .pipe(z.array(z.string().email("must list emails separated by commas")))
  .transform((emails) => (emails.length === 0 ? undefined : emails));

const envSchema = z
  .object({
    DATABASE_URL: postgresUrl,
    APP_URL: httpUrl,
    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z
      .string()
      .regex(/^\d+$/, "must be an integer")
      .transform(Number)
      .refine((port) => port >= 1 && port <= 65535, "must be between 1 and 65535"),
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,
    SMTP_FROM: z.string().min(1),
    /** Refuse to send without STARTTLS (production); local Mailpit has no TLS. */
    SMTP_REQUIRE_TLS: envFlag,
    ALLOWED_EMAILS: allowedEmails,
    /** Behind one reverse proxy (Caddy): read the client IP from X-Forwarded-For. */
    TRUST_PROXY: envFlag,
    GOOGLE_CLIENT_ID: optionalString,
    GOOGLE_CLIENT_SECRET: optionalString,
    /** `fixture`: offline cover fetchers for e2e runs (016 covers). */
    COVER_FETCHER: z
      .enum(["live", "fixture", ""])
      .optional()
      .transform((value) => (value === "fixture" ? "fixture" : "live")),
    COVER_CACHE_MAX_BYTES: optionalString.pipe(
      z
        .string()
        .regex(/^[1-9]\d*$/, "must be a positive integer")
        .transform(Number)
        .optional(),
    ),
    COVER_FIXTURE_LATENCY_MS: optionalString.pipe(
      z.string().regex(/^\d+$/, "must be an integer").transform(Number).optional(),
    ),
  })
  .superRefine((env, ctx) => {
    if (env.GOOGLE_CLIENT_ID !== undefined && env.GOOGLE_CLIENT_SECRET === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_CLIENT_SECRET"],
        message: "is required when GOOGLE_CLIENT_ID is set",
      });
    }
    if (env.GOOGLE_CLIENT_SECRET !== undefined && env.GOOGLE_CLIENT_ID === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["GOOGLE_CLIENT_ID"],
        message: "is required when GOOGLE_CLIENT_SECRET is set",
      });
    }
  });

export interface ServerConfig {
  readonly databaseUrl: string;
  readonly appUrl: string;
  readonly smtp: {
    readonly host: string;
    readonly port: number;
    readonly user: string | undefined;
    readonly password: string | undefined;
    readonly from: string;
    readonly requireTls: boolean;
  };
  readonly auth: {
    /** Emails allowed to create an account; undefined lets everyone sign up. */
    readonly allowedEmails: readonly string[] | undefined;
    /** Read the client IP from the rightmost X-Forwarded-For entry (one proxy hop). */
    readonly trustProxy: boolean;
  };
  readonly google: { readonly clientId: string; readonly clientSecret: string } | undefined;
  readonly covers: {
    /** `live` (Open Library, Wikidata, Commons) or `fixture` (e2e, no network). */
    readonly fetcher: "live" | "fixture";
    /** `cover_cache` size cap; the resolver default (512 MB) when unset. */
    readonly cacheMaxBytes: number | undefined;
    readonly fixtureLatencyMs: number;
  };
  /** Wishlist share links (018): on only with a valid `SHARE_LINK_SECRET`, else fail closed. */
  readonly sharing: SharingConfig;
}

export type SharingConfig =
  | { readonly enabled: true; readonly key: Uint8Array }
  | { readonly enabled: false; readonly reason: "unset" | "invalid" };

/** Shortest accepted key: 32 random bytes (43 base64url characters). */
const SHARE_LINK_SECRET_MIN_BYTES = 32;
const BASE64_OR_BASE64URL = /^[A-Za-z0-9+/_-]+={0,2}$/;

/**
 * `SHARE_LINK_SECRET`: base64url or standard base64 (padding optional) decoding to at least 32
 * bytes. Unset or empty → `unset`; anything else that fails → `invalid`. Never throws and never
 * puts the value in a message: sharing simply stays off (018 research R26).
 */
export function parseShareLinkSecret(raw: string | undefined): SharingConfig {
  if (raw === undefined || raw === "") return { enabled: false, reason: "unset" };
  const invalid = { enabled: false, reason: "invalid" } as const;
  if (!BASE64_OR_BASE64URL.test(raw)) return invalid;
  const unpadded = raw.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
  if (unpadded.length % 4 === 1) return invalid;
  let binary: string;
  try {
    binary = atob(unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, "="));
  } catch {
    return invalid;
  }
  if (binary.length < SHARE_LINK_SECRET_MIN_BYTES) return invalid;
  return { enabled: true, key: Uint8Array.from(binary, (char) => char.charCodeAt(0)) };
}

/** The one start-up line when sharing is off; it never contains the value. */
export function sharingDisabledMessage(reason: "unset" | "invalid"): string {
  return reason === "unset"
    ? "wishlist sharing disabled: SHARE_LINK_SECRET is not set"
    : "wishlist sharing disabled: SHARE_LINK_SECRET is invalid (needs at least 32 random bytes, base64 or base64url)";
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server configuration: ${details}`);
  }
  const parsed = result.data;
  return {
    databaseUrl: parsed.DATABASE_URL,
    appUrl: parsed.APP_URL,
    smtp: {
      host: parsed.SMTP_HOST,
      port: parsed.SMTP_PORT,
      user: parsed.SMTP_USER,
      password: parsed.SMTP_PASSWORD,
      from: parsed.SMTP_FROM,
      requireTls: parsed.SMTP_REQUIRE_TLS,
    },
    auth: {
      allowedEmails: parsed.ALLOWED_EMAILS,
      trustProxy: parsed.TRUST_PROXY,
    },
    google:
      parsed.GOOGLE_CLIENT_ID !== undefined && parsed.GOOGLE_CLIENT_SECRET !== undefined
        ? { clientId: parsed.GOOGLE_CLIENT_ID, clientSecret: parsed.GOOGLE_CLIENT_SECRET }
        : undefined,
    covers: {
      fetcher: parsed.COVER_FETCHER,
      cacheMaxBytes: parsed.COVER_CACHE_MAX_BYTES,
      fixtureLatencyMs: parsed.COVER_FIXTURE_LATENCY_MS ?? 0,
    },
    sharing: parseShareLinkSecret(env.SHARE_LINK_SECRET),
  };
}
