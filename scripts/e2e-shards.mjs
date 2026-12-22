#!/usr/bin/env node
// Splits the Playwright specs into CI shards of similar duration (.github/workflows/ci.yml, `e2e`).
// Playwright's own --shard counts tests, and a test lasts from 0.3 s to 40 s: the longest of 8
// shards then took almost twice as long as the shortest, and CI waits for the longest.
//
//   node scripts/e2e-shards.mjs <shard>/<total>    the spec files of one shard, one per line
//   node scripts/e2e-shards.mjs --update <run id…> measure again, from the logs of CI runs (gh)
//
// The specs come from the disk, the durations only weigh them: a new spec always runs (with the
// average weight), and an old scripts/e2e-durations.json costs balance, never a test.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const E2E_DIR = "tests/e2e";
const DURATIONS_FILE = path.join(ROOT, "scripts/e2e-durations.json");

/** Every spec file Playwright would find, sorted. */
export function listSpecs() {
  return readdirSync(path.join(ROOT, E2E_DIR), { recursive: true })
    .map((file) => `${E2E_DIR}/${String(file).split(path.sep).join("/")}`)
    .filter((file) => /\.(spec|test)\.[cm]?[jt]sx?$/.test(file))
    .sort();
}

/** Seconds per spec file, as last measured on CI. */
export function loadDurations() {
  return JSON.parse(readFileSync(DURATIONS_FILE, "utf8"));
}

/** Longest file first, each to the shard with the least time so far. */
export function planShards(specs, durations, total) {
  const known = specs.map((spec) => durations[spec]).filter((seconds) => seconds > 0);
  const average = known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const shards = Array.from({ length: total }, () => ({ seconds: 0, specs: [] }));
  const weighed = specs
    .map((spec) => ({ spec, seconds: durations[spec] ?? average }))
    .sort((a, b) => b.seconds - a.seconds || (a.spec < b.spec ? -1 : 1));
  for (const { spec, seconds } of weighed) {
    const lightest = shards.reduce((a, b) =>
      b.seconds < a.seconds || (b.seconds === a.seconds && b.specs.length < a.specs.length) ? b : a,
    );
    lightest.seconds += seconds;
    lightest.specs.push(spec);
  }
  return shards.map((shard) => shard.specs.sort());
}

const UNIT_SECONDS = { ms: 0.001, s: 1, m: 60 };

/** Seconds per spec file, from the `list` reporter's lines in a CI log. */
export function readDurations(log) {
  const tests = new Map();
  for (const raw of log.split("\n")) {
    const line = raw.replace(/\u001b\[[0-9;]*m/g, "").trimEnd();
    const match = /[✓✘]\s+\d+ \[chromium\] › ([^:]+):(\d+:\d+ › .*) \(([\d.]+)(ms|s|m)\)$/.exec(
      line,
    );
    if (!match) continue;
    const [, spec, title, value, unit] = match;
    // A retry replaces the failed run: its time is not the test's.
    const key = `${spec}:${title.replace(/ \(retry #\d+\)$/, "")}`;
    tests.set(key, { spec, seconds: Number(value) * UNIT_SECONDS[unit] });
  }
  const totals = {};
  for (const { spec, seconds } of tests.values()) totals[spec] = (totals[spec] ?? 0) + seconds;
  return Object.fromEntries(
    Object.keys(totals)
      .sort()
      .map((spec) => [spec, Math.max(1, Math.round(totals[spec]))]),
  );
}

/** Several runs are averaged: from one runner to the next, speed varies by half. */
function update(runIds) {
  const runs = runIds.map((runId) => {
    const log = execFileSync("gh", ["run", "view", runId, "--log"], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 512 * 1024 * 1024,
    });
    const measured = readDurations(log);
    if (Object.keys(measured).length === 0) throw new Error(`No e2e test in the log of ${runId}`);
    return measured;
  });
  // A spec with no chromium test (only `@perf` budgets) weighs nothing.
  const mean = (spec) => runs.reduce((sum, run) => sum + (run[spec] ?? 0), 0) / runs.length;
  const durations = Object.fromEntries(listSpecs().map((spec) => [spec, Math.round(mean(spec))]));
  writeFileSync(DURATIONS_FILE, `${JSON.stringify(durations, null, 2)}\n`);
  const loads = planShards(listSpecs(), durations, 8).map((shard) =>
    shard.reduce((sum, spec) => sum + durations[spec], 0),
  );
  console.log(`Seconds of tests in each of 8 shards: ${loads.join(" ")}`);
}

function main([command, ...runIds]) {
  if (command === "--update" && runIds.length > 0) return update(runIds);
  const [shard, total] = (/^(\d+)\/(\d+)$/.exec(command ?? "") ?? []).slice(1).map(Number);
  if (!(shard >= 1 && shard <= total)) {
    console.error("usage: node scripts/e2e-shards.mjs <shard>/<total> | --update <run id…>");
    process.exit(2);
  }
  const specs = planShards(listSpecs(), loadDurations(), total)[shard - 1];
  // No argument at all would make Playwright run everything.
  if (specs.length === 0) throw new Error(`Shard ${shard}/${total} has no spec: use fewer shards`);
  console.log(specs.join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
