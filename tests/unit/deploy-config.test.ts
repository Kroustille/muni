import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { parseShareLinkSecret } from "@/composition/config";
import { E2E_SHARE_LINK_SECRET } from "../../playwright.config";

/**
 * 018 FR-043: the share-link secret must never turn a deploy red. The production compose file
 * passes it with an empty default (never the `:?` required form), to the app only, and both env
 * templates document it empty with how to generate it.
 */

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/** Top-level service blocks of a compose file, by name (two-space indented keys under `services:`). */
function serviceBlocks(compose: string): Map<string, string> {
  const lines = compose.split("\n");
  const start = lines.findIndex((line) => line === "services:");
  const blocks = new Map<string, string>();
  let current: string | null = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break; // next top-level key
    const name = /^ {2}([a-z][\w-]*):\s*$/.exec(line)?.[1];
    if (name !== undefined) {
      current = name;
      blocks.set(name, "");
    } else if (current !== null) {
      blocks.set(current, `${blocks.get(current)}${line}\n`);
    }
  }
  return blocks;
}

/** The comment lines right above `NAME=` in an env template. */
function commentAbove(env: string, name: string): string {
  const lines = env.split("\n");
  const index = lines.findIndex((line) => line.startsWith(`${name}=`));
  const comments: string[] = [];
  for (let i = index - 1; i >= 0 && lines[i].startsWith("#"); i -= 1) comments.unshift(lines[i]);
  return comments.join("\n");
}

describe("deploy configuration for SHARE_LINK_SECRET", () => {
  const compose = read("deploy/docker-compose.yml");
  const services = serviceBlocks(compose);

  it("passes the secret to the app with an empty default", () => {
    expect(services.get("app")).toMatch(/^ {6}SHARE_LINK_SECRET: \$\{SHARE_LINK_SECRET:-\}$/m);
  });

  it("never requires it, so a deploy without it still starts", () => {
    expect(compose).not.toMatch(/SHARE_LINK_SECRET:\?/);
    expect(compose).not.toMatch(/SHARE_LINK_SECRET\?/);
    expect(compose).not.toMatch(/\$\{SHARE_LINK_SECRET\}/);
  });

  it("keeps it away from every other service, the migration job included", () => {
    expect([...services.keys()]).toEqual(expect.arrayContaining(["migrate", "app", "db"]));
    for (const [name, block] of services) {
      if (name !== "app") expect(block, name).not.toContain("SHARE_LINK_SECRET");
    }
  });

  it("gives e2e servers one fixed test-only key, and the compose smoke test none", () => {
    const script = read("scripts/dev/e2e.sh");
    const fromScript = /^e2e_share_link_secret="([^"]+)"$/m.exec(script)?.[1];
    expect(fromScript).toBe(E2E_SHARE_LINK_SECRET);
    expect(script).toContain('--env "SHARE_LINK_SECRET=$e2e_share_link_secret"');
    expect(read("playwright.config.ts")).toContain("SHARE_LINK_SECRET: E2E_SHARE_LINK_SECRET");
    expect(parseShareLinkSecret(E2E_SHARE_LINK_SECRET).enabled).toBe(true);
    // The production stack must prove it starts green with sharing off.
    expect(read("scripts/smoke-compose.sh")).not.toContain("SHARE_LINK_SECRET");
    for (const path of ["deploy/docker-compose.yml", "deploy/env.example", ".env.example"]) {
      expect(read(path), path).not.toContain(E2E_SHARE_LINK_SECRET);
    }
  });

  it.each(["deploy/env.example", ".env.example"])(
    "documents it empty in %s, with how to generate it",
    (path) => {
      const env = read(path);
      expect(env).toMatch(/^SHARE_LINK_SECRET=$/m);
      const comment = commentAbove(env, "SHARE_LINK_SECRET");
      expect(comment).toContain("openssl rand -base64 32");
      expect(comment).toMatch(/at least 32 random bytes/);
      expect(comment).toMatch(/[Ee]mpty/);
      expect(comment).toMatch(/strip/);
      expect(comment).toMatch(/every link/);
    },
  );
});
