import { describe, expect, it } from "vitest";

import { loadConfig } from "@/composition/config";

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
});
