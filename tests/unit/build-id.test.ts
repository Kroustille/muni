import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { BUILD_HEADER, BUILD_ID_ENV, resolveBuildId } from "@/composition/build-id";

/**
 * 023 US3 (FR-008): one value names a build everywhere: Next's build id, the revision of every
 * page the service worker stores, the worker's page cache names and a header on every answer.
 * Identical within one build, different between builds.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const SHA = "0123456789abcdef0123456789abcdef01234567";

describe("resolveBuildId", () => {
  it("takes the id given to the build (the image's build argument)", () => {
    expect(resolveBuildId({ [BUILD_ID_ENV]: SHA, GITHUB_SHA: "f".repeat(40) })).toBe(SHA);
  });

  it("takes the commit CI builds when no id is given", () => {
    expect(resolveBuildId({ GITHUB_SHA: SHA })).toBe(SHA);
    expect(resolveBuildId({ [BUILD_ID_ENV]: "  ", GITHUB_SHA: SHA })).toBe(SHA);
  });

  it("makes a new random id for every other build", () => {
    let n = 0;
    const next = () => `00000000-0000-4000-8000-00000000000${(n += 1)}`;
    const first = resolveBuildId({}, next);
    const second = resolveBuildId({ [BUILD_ID_ENV]: "" }, next);
    expect(first).not.toBe(second);
    expect(resolveBuildId({})).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses an id that cannot name a cache or a URL", () => {
    expect(() => resolveBuildId({ [BUILD_ID_ENV]: "a b" })).toThrow(BUILD_ID_ENV);
    expect(() => resolveBuildId({ GITHUB_SHA: "../x" })).toThrow("GITHUB_SHA");
    expect(() => resolveBuildId({ [BUILD_ID_ENV]: "x".repeat(65) })).toThrow();
  });

  it("names the header that carries it", () => {
    expect(BUILD_HEADER).toBe("x-muni-build");
  });
});

describe("the build id in the production image", () => {
  it("the Dockerfile passes its build argument to the build", () => {
    const dockerfile = read("Dockerfile");
    const builder = dockerfile.slice(
      dockerfile.indexOf("AS builder"),
      dockerfile.indexOf("AS runner"),
    );
    expect(builder).toMatch(new RegExp(`^ARG ${BUILD_ID_ENV}$`, "m"));
    expect(builder.indexOf(`ARG ${BUILD_ID_ENV}`)).toBeLessThan(builder.indexOf("yarn build"));
  });

  it("CI builds the image with the commit it tests", () => {
    const ci = read(".github/workflows/ci.yml");
    const docker = ci.slice(ci.indexOf("Build production image"));
    expect(docker).toMatch(
      new RegExp(`build-args: \\|?\\s*${BUILD_ID_ENV}=\\$\\{\\{ github\\.sha \\}\\}`),
    );
  });
});
