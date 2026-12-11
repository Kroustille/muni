import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { loadConfig, sharingDisabledMessage } from "@/composition/config";

const validEnv = {
  DATABASE_URL: "postgres://muni:muni@localhost:5432/muni",
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
  SMTP_FROM: "Muni <no-reply@muni.local>",
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
};

function without(name: keyof typeof validEnv): Record<string, string> {
  const env: Record<string, string> = { ...validEnv };
  delete env[name];
  return env;
}

describe("loadConfig", () => {
  it("parses a valid environment into a typed configuration", () => {
    const config = loadConfig(validEnv);

    expect(config.databaseUrl).toBe(validEnv.DATABASE_URL);
    expect(config.appUrl).toBe("http://localhost:3000");
    expect(config.smtp).toEqual({
      host: "localhost",
      port: 1025,
      user: undefined,
      password: undefined,
      from: "Muni <no-reply@muni.local>",
      requireTls: false,
    });
    expect(config.google).toEqual({
      clientId: "client-id",
      clientSecret: "client-secret",
    });
  });

  it("keeps SMTP credentials when provided", () => {
    const config = loadConfig({ ...validEnv, SMTP_USER: "u", SMTP_PASSWORD: "p" });

    expect(config.smtp.user).toBe("u");
    expect(config.smtp.password).toBe("p");
  });

  it.each(["DATABASE_URL", "APP_URL", "SMTP_HOST", "SMTP_PORT", "SMTP_FROM"] as const)(
    "fails fast naming %s when it is missing",
    (name) => {
      expect(() => loadConfig(without(name))).toThrow(name);
    },
  );

  it("leaves Google undefined when neither credential is set", () => {
    const bare = { ...validEnv } as Record<string, string>;
    delete bare.GOOGLE_CLIENT_ID;
    delete bare.GOOGLE_CLIENT_SECRET;
    expect(loadConfig(bare).google).toBeUndefined();
    expect(
      loadConfig({ ...validEnv, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }).google,
    ).toBeUndefined();
  });

  it("requires both Google credentials when one is set", () => {
    expect(() => loadConfig(without("GOOGLE_CLIENT_SECRET"))).toThrow("GOOGLE_CLIENT_SECRET");
    expect(() => loadConfig(without("GOOGLE_CLIENT_ID"))).toThrow("GOOGLE_CLIENT_ID");
    expect(() => loadConfig({ ...validEnv, GOOGLE_CLIENT_ID: "" })).toThrow("GOOGLE_CLIENT_ID");
  });

  it("rejects a DATABASE_URL that is not a PostgreSQL URL", () => {
    expect(() => loadConfig({ ...validEnv, DATABASE_URL: "mysql://x/y" })).toThrow("DATABASE_URL");
    expect(() => loadConfig({ ...validEnv, DATABASE_URL: "not a url" })).toThrow("DATABASE_URL");
  });

  it("rejects an APP_URL that is not an http(s) URL", () => {
    expect(() => loadConfig({ ...validEnv, APP_URL: "localhost:3000" })).toThrow("APP_URL");
    expect(() => loadConfig({ ...validEnv, APP_URL: "ftp://host" })).toThrow("APP_URL");
  });

  it.each(["abc", "0", "70000", "25.5"])("rejects SMTP_PORT %s", (port) => {
    expect(() => loadConfig({ ...validEnv, SMTP_PORT: port })).toThrow("SMTP_PORT");
  });

  it("reports every invalid variable in a single error", () => {
    const attempt = () => loadConfig({});

    expect(attempt).toThrow("DATABASE_URL");
    expect(attempt).toThrow("SMTP_FROM");
  });

  it("reads the cover settings, live fetchers and the default cap when unset", () => {
    expect(loadConfig(validEnv).covers).toEqual({
      fetcher: "live",
      cacheMaxBytes: undefined,
      fixtureLatencyMs: 0,
    });
    expect(
      loadConfig({
        ...validEnv,
        COVER_FETCHER: "fixture",
        COVER_CACHE_MAX_BYTES: "1048576",
        COVER_FIXTURE_LATENCY_MS: "500",
      }).covers,
    ).toEqual({ fetcher: "fixture", cacheMaxBytes: 1048576, fixtureLatencyMs: 500 });
    expect(
      loadConfig({ ...validEnv, COVER_FETCHER: "", COVER_CACHE_MAX_BYTES: "" }).covers,
    ).toMatchObject({
      fetcher: "live",
      cacheMaxBytes: undefined,
    });
  });

  it("rejects invalid cover settings", () => {
    expect(() => loadConfig({ ...validEnv, COVER_FETCHER: "mock" })).toThrow("COVER_FETCHER");
    expect(() => loadConfig({ ...validEnv, COVER_CACHE_MAX_BYTES: "0" })).toThrow(
      "COVER_CACHE_MAX_BYTES",
    );
    expect(() => loadConfig({ ...validEnv, COVER_FIXTURE_LATENCY_MS: "-1" })).toThrow(
      "COVER_FIXTURE_LATENCY_MS",
    );
  });

  describe("auth hardening", () => {
    it("allows every email and trusts no proxy when the variables are unset or empty", () => {
      expect(loadConfig(validEnv).auth).toEqual({ allowedEmails: undefined, trustProxy: false });
      expect(loadConfig({ ...validEnv, ALLOWED_EMAILS: "", TRUST_PROXY: "" }).auth).toEqual({
        allowedEmails: undefined,
        trustProxy: false,
      });
      expect(loadConfig({ ...validEnv, ALLOWED_EMAILS: " , " }).auth.allowedEmails).toBeUndefined();
    });

    it("parses ALLOWED_EMAILS as a trimmed, lowercased, comma-separated list", () => {
      const config = loadConfig({
        ...validEnv,
        ALLOWED_EMAILS: " Ada@Example.test ,grace@example.test,, ADA@example.test ",
      });

      expect(config.auth.allowedEmails).toEqual(["ada@example.test", "grace@example.test"]);
    });

    it("rejects an ALLOWED_EMAILS entry that is not an email", () => {
      expect(() =>
        loadConfig({ ...validEnv, ALLOWED_EMAILS: "ada@example.test, not-an-email" }),
      ).toThrow("ALLOWED_EMAILS");
    });

    it.each([
      ["1", true],
      ["true", true],
      ["0", false],
      ["false", false],
    ])("reads TRUST_PROXY=%s as %s", (value, expected) => {
      expect(loadConfig({ ...validEnv, TRUST_PROXY: value }).auth.trustProxy).toBe(expected);
    });

    it("rejects an unknown TRUST_PROXY value", () => {
      expect(() => loadConfig({ ...validEnv, TRUST_PROXY: "yes please" })).toThrow("TRUST_PROXY");
    });

    it.each([
      [undefined, false],
      ["", false],
      ["false", false],
      ["0", false],
      ["true", true],
      ["1", true],
    ])("reads SMTP_REQUIRE_TLS=%s as %s", (value, expected) => {
      expect(loadConfig({ ...validEnv, SMTP_REQUIRE_TLS: value }).smtp.requireTls).toBe(expected);
    });

    it("rejects an unknown SMTP_REQUIRE_TLS value", () => {
      expect(() => loadConfig({ ...validEnv, SMTP_REQUIRE_TLS: "maybe" })).toThrow(
        "SMTP_REQUIRE_TLS",
      );
    });
  });

  describe("SHARE_LINK_SECRET (018, fail closed)", () => {
    /** 32 bytes whose standard base64 holds `+`, `/` and the `=` padding. */
    const SLASHY = Uint8Array.from([
      ...Array.from({ length: 5 }, () => [0xfb, 0xef, 0xbe]).flat(),
      ...Array.from({ length: 5 }, () => [0xff, 0xff, 0xff]).flat(),
      0x01,
      0x02,
    ]);
    const RANDOM = Uint8Array.from(randomBytes(32));

    const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
    const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

    it("is off with reason unset when the variable is missing or empty", () => {
      expect(loadConfig(validEnv).sharing).toEqual({ enabled: false, reason: "unset" });
      expect(loadConfig({ ...validEnv, SHARE_LINK_SECRET: "" }).sharing).toEqual({
        enabled: false,
        reason: "unset",
      });
    });

    it("decodes 32 random bytes written as base64url (43 characters)", () => {
      const value = base64url(RANDOM);
      expect(value).toHaveLength(43);
      const sharing = loadConfig({ ...validEnv, SHARE_LINK_SECRET: value }).sharing;
      expect(sharing.enabled).toBe(true);
      if (!sharing.enabled) return;
      expect(sharing.key).toBeInstanceOf(Uint8Array);
      expect([...sharing.key]).toEqual([...RANDOM]);
    });

    it("decodes standard base64 with `+`, `/` and `=` (44 characters), or without the padding", () => {
      const value = base64(SLASHY);
      expect(value).toHaveLength(44);
      expect(value).toMatch(/\+/);
      expect(value).toMatch(/\//);
      expect(value.endsWith("=")).toBe(true);
      for (const written of [value, value.replace(/=+$/, "")]) {
        const sharing = loadConfig({ ...validEnv, SHARE_LINK_SECRET: written }).sharing;
        expect(sharing.enabled).toBe(true);
        if (sharing.enabled) expect([...sharing.key]).toEqual([...SLASHY]);
      }
    });

    it("accepts a longer key", () => {
      const sharing = loadConfig({
        ...validEnv,
        SHARE_LINK_SECRET: base64url(Uint8Array.from(randomBytes(64))),
      }).sharing;
      expect(sharing.enabled && sharing.key.length).toBe(64);
    });

    const invalidValues: [string, string][] = [
      ["42 characters", base64url(RANDOM).slice(0, 42)],
      ["31 decoded bytes", base64(Uint8Array.from(randomBytes(31)))],
      ["a value stripped by tr -d '/+='", base64(SLASHY).replace(/[/+=]/g, "")],
      ["a leading space", ` ${base64url(RANDOM)}`],
      ["a space inside", `${base64url(RANDOM).slice(0, 20)} ${base64url(RANDOM).slice(20)}`],
      ["characters outside base64", `${base64url(RANDOM).slice(0, 40)}!@#`],
      ["padding in the middle", `${base64(SLASHY).slice(0, 20)}=${base64(SLASHY).slice(20)}`],
      ["a length no base64 has (4n + 1)", `${base64url(RANDOM)}AA`],
    ];

    it.each(invalidValues)(
      "turns sharing off with reason invalid for %s, never throwing",
      (_, value) => {
        let config: ReturnType<typeof loadConfig> | undefined;
        expect(() => {
          config = loadConfig({ ...validEnv, SHARE_LINK_SECRET: value });
        }).not.toThrow();
        expect(config?.sharing).toEqual({ enabled: false, reason: "invalid" });
        // The rest of the configuration is untouched.
        expect(config?.databaseUrl).toBe(validEnv.DATABASE_URL);
        expect(config?.appUrl).toBe(validEnv.APP_URL);
        expect(config?.google).toEqual({ clientId: "client-id", clientSecret: "client-secret" });
        expect(JSON.stringify(config?.sharing)).not.toContain(value.trim());
      },
    );

    it("never echoes the value, in a configuration error or in the start-up line", () => {
      const value = `${base64url(RANDOM).slice(0, 30)}!!`;
      const env: Record<string, string> = { ...validEnv, SHARE_LINK_SECRET: value };
      delete env.DATABASE_URL;
      let message = "";
      try {
        loadConfig(env);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain("DATABASE_URL");
      expect(message).not.toContain(value);
      expect(message).not.toContain("SHARE_LINK_SECRET");

      expect(sharingDisabledMessage("unset")).toBe(
        "wishlist sharing disabled: SHARE_LINK_SECRET is not set",
      );
      expect(sharingDisabledMessage("invalid")).toBe(
        "wishlist sharing disabled: SHARE_LINK_SECRET is invalid (needs at least 32 random bytes, base64 or base64url)",
      );
    });
  });
});
