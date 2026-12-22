import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The image is built next to the tests, so its tags (what Deploy pulls) must wait for them:
 * `publish` alone names the image, once every required job is green.
 */

const ci = readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8");

/** Each job's block, without its comments. */
const jobs = new Map(
  ci
    .slice(ci.indexOf("\njobs:\n") + "\njobs:\n".length)
    .replace(/^\s*#.*\n/gm, "")
    .split(/^(?= {2}[a-z0-9_-]+:$)/m)
    .map((block) => [/^ {2}([a-z0-9_-]+):$/m.exec(block)?.[1] ?? "", block] as const),
);
const MAIN_ONLY = "github.event_name == 'push' && github.ref == 'refs/heads/main'";

describe("CI publishes only what it tested", () => {
  it("tags the image after every job but the advisory one", () => {
    const required = [...jobs.keys()].filter((job) => job !== "publish" && job !== "perf");
    expect(required.sort()).toEqual(["build", "checks", "docker", "e2e", "unit"]);
    const needs = /needs: \[(.*)\]/.exec(jobs.get("publish")!)![1]!.split(", ");
    expect(needs.sort()).toEqual(required);
  });

  it("publishes on a push to main only, never past a red job", () => {
    const publish = jobs.get("publish")!;
    expect(publish).toContain(`    if: ${MAIN_ONLY}\n`);
    expect(publish).not.toMatch(/always\(\)|cancelled\(\)|failure\(\)|continue-on-error/);
  });

  it("the build pushes by digest, without a tag, and only from main", () => {
    const docker = jobs.get("docker")!;
    expect(docker).toContain("push-by-digest=true");
    expect(docker).toContain(`push=\${{ ${MAIN_ONLY} }}`);
    const build = docker.slice(docker.indexOf("Build production image"));
    expect(build).not.toMatch(/^\s+(tags|push):/m);
    for (const [name, job] of jobs) {
      if (name !== "publish") expect(job, name).not.toContain(":latest");
      if (name !== "publish" && name !== "docker") expect(job, name).not.toContain("packages:");
    }
  });

  it("every spec shard runs", () => {
    const [, shards, total] = /shard: \[([\d, ]+)\]\s+total: \[(\d+)\]/.exec(jobs.get("e2e")!)!;
    expect(shards!.split(", ").map(Number)).toEqual(
      Array.from({ length: Number(total) }, (_, index) => index + 1),
    );
  });
});
