#!/usr/bin/env node
// Picks the Playwright specs a change impacts (scripts/dev/e2e.sh --affected). It errs on the
// side of running more: app code that maps to nothing runs the smoke set, never zero specs.
//
//   node scripts/dev/affected-specs.mjs [--base <rev>] [--head <rev>] [--files] [--paths] [--max N]
//
// Prints one line per selected spec with why (stderr with --paths, which prints only the spec
// paths on stdout for e2e.sh). Rules: docs/dev-tooling.md (e2e.sh) and tests/e2e/affected-map.json.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const E2E_DIR = "tests/e2e";
export const MAP_FILE = `${E2E_DIR}/affected-map.json`;
/** Seconds per spec, measured on CI (scripts/e2e-shards.mjs). */
const DURATIONS_FILE = "scripts/e2e-durations.json";

/** Path segments that name a layer or a technical role, never a feature area. */
const STOP_KEYS = new Set([
  "src",
  "app",
  "api",
  "lib",
  "domain",
  "application",
  "adapters",
  "components",
  "composition",
  "i18n",
  "ports",
  "shared",
  "server",
  "client",
  "browser",
  "http",
  "node",
  "indexeddb",
  "postgres",
  "page",
  "layout",
  "route",
  "index",
  "db",
  "migrations",
  "tests",
  "public",
  "use",
]);
/** Leading words that say how a file is wired, not what it is about. */
const ROLE_PREFIXES = ["use", "client", "browser", "http", "indexeddb", "postgres", "pg"];

/** `*` (any run but `/`), `**` (any run, `/` included), `?`, `{a,b}`. */
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        i++;
        if (glob[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else {
          re += ".*";
        }
      } else {
        re += "[^/]*";
      }
    } else if (c === "?") re += "[^/]";
    else if (c === "{") {
      const end = glob.indexOf("}", i);
      re += `(?:${glob
        .slice(i + 1, end)
        .split(",")
        .map((part) => part.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*"))
        .join("|")})`;
      i = end;
    } else re += c.replace(/[.+^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

const matchesAny = (file, globs) => globs.some((glob) => globToRegExp(glob).test(file));

/** `tests/e2e/auth.spec.ts` → `auth`. */
export const specName = (file) => path.posix.basename(file).replace(/\.spec\.ts$/, "");
export const specPath = (name) => `${E2E_DIR}/${name}.spec.ts`;
const stripExt = (file) => file.replace(/\.(?:ts|tsx|mts|mjs|js|json)$/, "");

/** Spec names matching a pattern list (`auth`, `sync*`, `@smoke`). */
export function expandSpecPatterns(patterns, specNames, sets = {}) {
  const out = new Set();
  for (const pattern of patterns) {
    if (pattern.startsWith("@")) {
      for (const name of expandSpecPatterns(sets[pattern.slice(1)] ?? [], specNames, sets))
        out.add(name);
      continue;
    }
    const re = globToRegExp(pattern);
    for (const name of specNames) if (re.test(name)) out.add(name);
  }
  return out;
}

/** A path segment as kebab-case words: `(auth)` → auth, `SessionGate.tsx` → session gate. */
export function segmentWords(segment) {
  if (segment.startsWith("[")) return [];
  let s = segment
    .replace(/^\((.*)\)$/, "$1")
    .replace(/\..*$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/_/g, "-")
    .toLowerCase()
    .replace(/^[0-9-]+/, "");
  let words = s.split("-").filter(Boolean);
  while (words.length > 1 && ROLE_PREFIXES.includes(words[0])) words = words.slice(1);
  return words;
}

/** Singular and plural spellings of the first words (`movie-quote` → movies-quotes, …). */
function variants(words) {
  let out = [[]];
  words.forEach((word, i) => {
    const forms =
      i < 3
        ? [word, word.endsWith("s") && word.length > 3 ? word.slice(0, -1) : `${word}s`]
        : [word];
    out = out.flatMap((prefix) => forms.map((form) => [...prefix, form]));
  });
  return [...new Set(out.map((parts) => parts.join("-")))];
}

/**
 * Specs of the area a segment names: the longest leading run of its words that matches a spec
 * name prefix (`music-practice-log-repository` → music-practice-*) or an alias.
 */
export function matchArea(words, specNames, aliases = {}, sets = {}) {
  for (let n = words.length; n >= 1; n--) {
    const hits = new Set();
    let key = null;
    for (const candidate of variants(words.slice(0, n))) {
      if (STOP_KEYS.has(candidate)) continue;
      const before = hits.size;
      if (aliases[candidate])
        for (const name of expandSpecPatterns(aliases[candidate], specNames, sets)) hits.add(name);
      for (const name of specNames)
        if (name === candidate || name.startsWith(`${candidate}-`)) hits.add(name);
      if (hits.size > before && key === null) key = candidate;
    }
    if (hits.size) return { key, specs: hits };
  }
  return null;
}

/** Feature areas of an app file: every directory and its file name that name one. */
export function areasOf(file, specNames, aliases = {}, sets = {}) {
  const found = [];
  for (const segment of file.split("/")) {
    const hit = matchArea(segmentWords(segment), specNames, aliases, sets);
    if (hit && !found.some((f) => f.key === hit.key)) found.push(hit);
  }
  return found;
}

/** Relative and `@/` import targets of a source file, repo-relative and extensionless. */
export function importTargets(file, source) {
  const targets = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g;
  for (const match of source.matchAll(re)) {
    const spec = match[1];
    let target = null;
    if (spec.startsWith("."))
      target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    else if (spec.startsWith("@/")) target = `src/${spec.slice(2)}`;
    if (target) targets.push(stripExt(target));
  }
  return targets;
}

/**
 * For each spec, every file it reaches through imports, following helpers inside tests/e2e:
 * Map<spec name, Map<extensionless target, helper it came through or null>>.
 */
export function importClosure(e2eSources) {
  const imports = new Map();
  for (const [file, source] of Object.entries(e2eSources))
    imports.set(stripExt(file), importTargets(file, source));
  const closures = new Map();
  for (const file of Object.keys(e2eSources)) {
    if (!file.endsWith(".spec.ts")) continue;
    const reached = new Map();
    const stack = (imports.get(stripExt(file)) ?? []).map((target) => [target, null]);
    while (stack.length) {
      const [target, via] = stack.pop();
      if (reached.has(target)) continue;
      reached.set(target, via);
      const next = imports.get(target);
      if (next) for (const t of next) stack.push([t, via ?? `${path.posix.basename(target)}.ts`]);
    }
    closures.set(specName(file), reached);
  }
  return closures;
}

const isAppFile = (file) => !file.startsWith("tests/");

/** Reason kinds, strongest first: the first reason printed for a spec is its strongest. */
const RANK = { spec: 0, import: 1, map: 2, area: 3, smoke: 4 };

/**
 * Selection. `changed`: repo-relative paths (deleted ones included). `e2eSources`: every
 * tests/e2e/*.ts file → its content. Returns the specs with their reasons (strongest first),
 * what each changed file led to, and why nothing runs when nothing does.
 */
export function selectAffectedSpecs({ changed, e2eSources, map }) {
  const sets = map.sets ?? {};
  const aliases = map.aliases ?? {};
  const overrides = map.overrides ?? [];
  const specNames = Object.keys(e2eSources)
    .filter((file) => file.endsWith(".spec.ts"))
    .map(specName)
    .sort();
  const closures = importClosure(e2eSources);
  const reasons = new Map();
  const add = (name, kind, why) => {
    if (!reasons.has(name)) reasons.set(name, []);
    const list = reasons.get(name);
    if (!list.some((r) => r.why === why)) list.push({ kind, why });
  };
  const files = [];
  let relevant = 0;

  for (const file of [...new Set(changed)].sort()) {
    if (matchesAny(file, map.ignore ?? [])) {
      files.push({ file, outcome: "ignored", specs: [] });
      continue;
    }
    relevant++;
    const hits = new Set();
    const ways = new Set();
    const hit = (name, kind, why) => {
      hits.add(name);
      ways.add(kind);
      add(name, kind, why);
    };
    if (
      file.startsWith(`${E2E_DIR}/`) &&
      file.endsWith(".spec.ts") &&
      specNames.includes(specName(file))
    ) {
      hit(specName(file), "spec", "changed spec");
    }
    const rules = overrides.filter((rule) => matchesAny(file, rule.files));
    const exclusive = rules.some((rule) => rule.exclusive);
    if (!exclusive) {
      const key = stripExt(file);
      for (const [name, reached] of closures) {
        for (const target of [key, key.replace(/\/index$/, "")]) {
          if (!reached.has(target)) continue;
          const via = reached.get(target);
          hit(name, "import", `imports ${file}${via ? ` (via ${via})` : ""}`);
          break;
        }
      }
    }
    for (const rule of rules) {
      for (const name of expandSpecPatterns(rule.specs, specNames, sets))
        hit(name, "map", `${rule.why}: ${file}`);
    }
    if (!exclusive && isAppFile(file)) {
      for (const area of areasOf(file, specNames, aliases, sets)) {
        for (const name of area.specs) hit(name, "area", `area ${area.key}: ${file}`);
      }
    }
    if (hits.size === 0 && isAppFile(file)) {
      for (const name of expandSpecPatterns(["@smoke"], specNames, sets)) {
        hit(name, "smoke", `no area matched, smoke set: ${file}`);
      }
    }
    const outcome = hits.size === 0 ? "unused test support" : [...ways].join("+");
    files.push({ file, outcome, specs: [...hits].sort() });
  }

  const selected = [...reasons.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, list]) => ({
      spec: specPath(name),
      reasons: [...list].sort((a, b) => RANK[a.kind] - RANK[b.kind]).map((r) => r.why),
      rank: Math.min(...list.map((r) => RANK[r.kind])),
    }));
  let nothing = null;
  if (changed.length === 0) nothing = "no change since the base";
  else if (selected.length === 0 && relevant === 0)
    nothing = "only docs, specs, unit tests or tooling changed";
  else if (selected.length === 0) nothing = "only test support files that no spec imports changed";
  return { selected, files, nothing };
}

/**
 * The `max` specs with the strongest reasons (a changed spec, then an imported file, the map, the
 * area); on a tie the shortest first, so the local run stays short. CI runs them all anyway.
 */
export function capSelection(selected, max, durations = {}) {
  if (selected.length <= max) return { kept: selected, left: [] };
  const byStrength = [...selected].sort(
    (a, b) => a.rank - b.rank || (durations[a.spec] ?? 0) - (durations[b.spec] ?? 0),
  );
  // Changed specs are what the agent is writing: never left out.
  const count = Math.max(max, byStrength.filter((s) => s.rank === RANK.spec).length);
  const kept = new Set(byStrength.slice(0, count));
  return { kept: selected.filter((s) => kept.has(s)), left: selected.filter((s) => !kept.has(s)) };
}

/** One line per spec: `tests/e2e/x.spec.ts  ← strongest reason (+N more)`. */
export function formatSelection({ selected, nothing }, header) {
  const lines = [header];
  if (nothing) lines.push(`  nothing to run: ${nothing}`);
  const width = Math.max(0, ...selected.map((s) => s.spec.length));
  for (const { spec, reasons } of selected) {
    const more = reasons.length > 1 ? ` (+${reasons.length - 1} more)` : "";
    lines.push(`  ${spec.padEnd(width)}  ← ${reasons[0]}${more}`);
  }
  return lines.join("\n");
}

/** One line per changed file: how it was mapped and how many specs it selects. */
export function formatFiles({ files }) {
  return files
    .map(
      ({ file, outcome, specs }) =>
        `  ${file}  → ${outcome}${specs.length ? ` (${specs.length} spec(s))` : ""}`,
    )
    .join("\n");
}

// --- CLI -----------------------------------------------------------------------------------

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function defaultBase(root) {
  for (const upstream of ["main", "origin/main"]) {
    try {
      return {
        rev: git(root, ["merge-base", "HEAD", upstream]),
        label: `merge-base with ${upstream}`,
      };
    } catch {
      // try the next one
    }
  }
  throw new Error("no main branch to compare with: pass --base <rev>");
}

const USAGE = `Usage: node scripts/dev/affected-specs.mjs [--base <rev>] [--head <rev>] [--files] [--paths]

  --base <rev>  compare with this revision (default: merge-base of HEAD with main)
  --head <rev>  compare base with this revision instead of the working tree (untracked
                files then left out), e.g. to replay a range of main
  --files       also print each changed file and what it mapped to
  --paths       print only the spec paths on stdout (the explanation goes to stderr)
  --max <N>     keep the N specs with the strongest reasons (changed specs always stay)`;

function main(argv) {
  let base = null;
  let head = null;
  let pathsOnly = false;
  let showFiles = false;
  let max = Infinity;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--base" || arg === "--head") {
      const value = argv[++i];
      if (!value) throw new Error(`${arg} needs a revision`);
      if (arg === "--base") base = value;
      else head = value;
    } else if (arg === "--max") {
      max = Number(argv[++i]);
      if (!(max >= 1)) throw new Error("--max needs a number of specs");
    } else if (arg === "--paths") pathsOnly = true;
    else if (arg === "--files") showFiles = true;
    else if (arg === "-h" || arg === "--help") {
      console.log(USAGE);
      return 0;
    } else {
      console.error(`error: unknown argument ${arg}`);
      return 2;
    }
  }
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]);
  const { rev, label } = base
    ? { rev: git(root, ["rev-parse", "--verify", `${base}^{commit}`]), label: base }
    : defaultBase(root);
  const changed = head
    ? git(root, ["diff", "--name-only", "--no-renames", rev, head, "--"]).split("\n")
    : [
        ...git(root, ["diff", "--name-only", "--no-renames", rev, "--"]).split("\n"),
        ...git(root, ["ls-files", "-o", "--exclude-standard"]).split("\n"),
      ];
  const changedFiles = [...new Set(changed.filter(Boolean))];
  const e2eSources = {};
  for (const name of readdirSync(path.join(root, E2E_DIR))) {
    if (name.endsWith(".ts"))
      e2eSources[`${E2E_DIR}/${name}`] = readFileSync(path.join(root, E2E_DIR, name), "utf8");
  }
  const map = JSON.parse(readFileSync(path.join(root, MAP_FILE), "utf8"));
  const result = selectAffectedSpecs({ changed: changedFiles, e2eSources, map });
  const durations = JSON.parse(readFileSync(path.join(root, DURATIONS_FILE), "utf8"));
  const { kept, left } = capSelection(result.selected, max, durations);
  const range = `${rev.slice(0, 9)}${head ? `..${head}` : ""}`;
  const header = `affected: ${result.selected.length} spec(s) from ${changedFiles.length} changed file(s) since ${range} (${label})`;
  let text = formatSelection({ ...result, selected: kept }, header);
  if (left.length > 0) text += `\n  … ${left.length} more left to CI (--max ${max})`;
  if (showFiles && result.files.length) text += `\nchanged files:\n${formatFiles(result)}`;
  if (pathsOnly) {
    console.error(text);
    for (const { spec } of kept) if (existsSync(path.join(root, spec))) console.log(spec);
  } else {
    console.log(text);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`error: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 2;
  }
}
