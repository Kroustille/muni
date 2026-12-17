// Pure helpers behind scripts/dev/brief.mjs and scripts/dev/agents.mjs: task extraction from a
// spec's tasks.md, section references, repo paths, exported signatures, port choice and the
// agents registry. No I/O here except the small registry/ss helpers at the end; tested in
// tests/unit/dev-tooling/brief.test.ts.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// ---------------------------------------------------------------------------------------------
// Task ids

/** "T2418-T2422,T2430" → ["T2418", …, "T2422", "T2430"] (hyphen or en dash; order kept). */
export function parseTaskIds(arg) {
  const ids = [];
  for (const part of String(arg)
    .split(/[\s,]+/)
    .filter(Boolean)) {
    const range = /^([A-Z]+)(\d+)\s*[-–]\s*(?:([A-Z]+))?(\d+)$/.exec(part);
    if (range) {
      const [, prefix, from, toPrefix, to] = range;
      if (toPrefix && toPrefix !== prefix) throw new Error(`mixed range: ${part}`);
      const a = Number(from);
      const b = Number(to);
      if (b < a) throw new Error(`reversed range: ${part}`);
      for (let n = a; n <= b; n++) ids.push(prefix + String(n).padStart(from.length, "0"));
      continue;
    }
    if (!/^[A-Z]+\d+$/.test(part)) throw new Error(`not a task id or range: ${part}`);
    ids.push(part);
  }
  return [...new Set(ids)];
}

// ---------------------------------------------------------------------------------------------
// Markdown

const FENCE = /^\s*(```|~~~)/;

/** Headings outside fenced code: { level, text, line, slug, path } (line is 0-based). */
export function parseHeadings(md) {
  const lines = md.split("\n");
  const headings = [];
  const stack = [];
  let inFence = false;
  const seen = new Map();
  lines.forEach((line, index) => {
    if (FENCE.test(line)) inFence = !inFence;
    if (inFence) return;
    const match = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (!match) return;
    const level = match[1].length;
    const text = match[2];
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    let slug = slugify(text);
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    if (count) slug = `${slug}-${count}`;
    const heading = { level, text, line: index, slug, path: [...stack.map((h) => h.text), text] };
    // The document title (a lone level-1 heading) is left out of paths: every section has it.
    if (level > 1) stack.push(heading);
    headings.push(heading);
  });
  return headings;
}

/** GitHub's heading anchor. */
export function slugify(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/ /g, "-");
}

function sectionFrom(md, heading, headings) {
  const lines = md.split("\n");
  const next = headings.find((h) => h.line > heading.line && h.level <= heading.level);
  const end = next ? next.line : lines.length;
  const body = lines
    .slice(heading.line + 1, end)
    .join("\n")
    .replace(/^\n+|\n+$/g, "")
    .replace(/\n+(?:-{3,}|\*{3,})$/, "");
  return {
    heading: heading.text,
    slug: heading.slug,
    path: heading.path,
    startLine: heading.line + 1,
    endLine: end,
    body,
    children: headings
      .filter((h) => h.line > heading.line && h.line < end && h.level === heading.level + 1)
      .map((h) => h.text),
  };
}

/** The section under the heading with this anchor, children included. */
export function sectionText(md, slug) {
  const headings = parseHeadings(md);
  const heading = headings.find((h) => h.slug === slug);
  return heading ? sectionFrom(md, heading, headings) : null;
}

const normalize = (s) =>
  s
    .toLowerCase()
    .replace(/[`*_]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** { file, anchor } or { file, mention } → the section, or null. */
export function resolveReference(md, ref) {
  if (ref.anchor) return sectionText(md, decodeURIComponent(ref.anchor).toLowerCase());
  const headings = parseHeadings(md).filter((h) => h.level > 1);
  const wanted = normalize(ref.mention);
  if (!wanted) return null;
  const heading =
    headings.find((h) => normalize(h.text) === wanted) ??
    headings.find((h) => normalize(h.text).startsWith(wanted)) ??
    headings.find((h) => normalize(h.text).includes(wanted));
  return heading ? sectionFrom(md, heading, parseHeadings(md)) : null;
}

const DOC_NAMES = "spec|plan|research|data-model|quickstart|tasks";

/** Anchors (`plan.md#x`, `contracts/a.md#y`) first, then « plan § X » mentions. */
export function findReferences(text) {
  const refs = [];
  const seen = new Set();
  const push = (ref) => {
    const key = JSON.stringify(ref);
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(ref);
    }
  };
  for (const m of text.matchAll(/((?:[\w.-]+\/)*[\w.-]+\.md)#([\w%-]+)/g)) {
    push({ file: m[1], anchor: m[2] });
  }
  const mention = new RegExp(`\\b(${DOC_NAMES})\\s*§\\s*([^\\]\\)\\n,;:.]+)`, "g");
  for (const m of text.matchAll(mention)) {
    const words = m[2].trim();
    if (words) push({ file: `${m[1]}.md`, mention: words });
  }
  return refs;
}

/** FR-014, SC-004, NFR-002 … in order of first appearance. */
export function extractSpecIds(text) {
  return [...new Set([...text.matchAll(/\b(?:N?FR|SC)-\d{3}[a-z]?\b/g)].map((m) => m[0]))];
}

/** The spec line that defines FR-014 (`- **FR-014**: …`), or null. */
export function specIdLine(specMd, id) {
  const line = specMd.split("\n").find((l) => l.includes(`**${id}**`));
  return line ? line.trim() : null;
}

/** spec.md's « User Story N » section, or null. */
export function userStorySection(specMd, story) {
  const n = story.replace(/^US/, "");
  const headings = parseHeadings(specMd);
  const heading = headings.find((h) => new RegExp(`^User Story ${n}\\b`).test(h.text));
  return heading ? sectionFrom(specMd, heading, headings) : null;
}

// ---------------------------------------------------------------------------------------------
// tasks.md

const TASK_LINE = /^- \[[ xX]\] ([A-Z]+\d+)\b/;
const INDEPENDENT = /^\*\*Independent [Tt]est\*\*:?\s*(.*)$/;

/**
 * Each wanted task verbatim, in document order (its line, then its indented sub-bullets and paragraphs), with the
 * phase (nearest `##` heading) and that phase's « Independent test » line.
 */
export function extractTasks(tasksMd, ids) {
  const lines = tasksMd.split("\n");
  const found = new Map();
  let phase = null;
  let independentTest = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = /^##\s+(.*)$/.exec(line);
    if (heading) {
      phase = heading[1].trim();
      independentTest = null;
      // The phase's independent test may sit anywhere before its first task.
      for (let j = i + 1; j < lines.length && !/^##\s/.test(lines[j]); j++) {
        const m = INDEPENDENT.exec(lines[j].trim());
        if (m) {
          independentTest = m[1].trim();
          break;
        }
      }
      continue;
    }
    const task = TASK_LINE.exec(line);
    if (!task || !ids.includes(task[1])) continue;
    const block = [line];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const next = lines[j];
      if (next.trim() === "" || /^\s+\S/.test(next)) block.push(next);
      else break;
    }
    while (block.length && block[block.length - 1].trim() === "") block.pop();
    const text = block.join("\n");
    found.set(task[1], {
      id: task[1],
      text,
      phase,
      independentTest,
      stories: [...new Set([...line.matchAll(/\[(US\d+)\]/g)].map((m) => m[1]))],
    });
  }
  return {
    // Document order, so tasks group under their phase.
    tasks: [...found.values()],
    missing: ids.filter((id) => !found.has(id)),
  };
}

// ---------------------------------------------------------------------------------------------
// Repo paths

const EXTENSIONS = "tsx?|mts|mjs|cjs|jsx?|json|md|css|sh|sql|ya?ml|svg|png|txt|html";
const SPEC_DOCS = new Set([
  "spec.md",
  "plan.md",
  "tasks.md",
  "research.md",
  "data-model.md",
  "quickstart.md",
]);
const TOP_DIRS = "src|tests|scripts|db|docs|specs|public|deploy|docker|assets|\\.github";

function looksLikePath(token) {
  if (!token || /\s|[(){}=:<>$"',;|]/.test(token) || token.startsWith("/")) return false;
  if (token.includes("#")) return false;
  if (new RegExp(`^(?:${TOP_DIRS})/`).test(token)) return true;
  if (SPEC_DOCS.has(token)) return false;
  return new RegExp(`^[\\w.@\\[\\]/*-]+\\.(?:${EXTENSIONS})$`).test(token);
}

/** Backticked repo paths, then bare `src/…`-style paths, in order, without duplicates. */
export function extractPaths(text) {
  const out = [];
  const add = (p) => {
    const path = p.replace(/[.,;:]+$/, "");
    if (looksLikePath(path) && !out.includes(path)) out.push(path);
  };
  for (const m of text.matchAll(/`([^`\n]+)`/g)) add(m[1].trim());
  const withoutCode = text.replace(/`[^`\n]*`/g, " ").replace(/\]\([^)]*\)/g, "]");
  const bare = new RegExp(
    `(?:^|[\\s(\\[])((?:${TOP_DIRS})/[\\w.@\\[\\]/-]+\\.(?:${EXTENSIONS}))(?=$|[\\s).,;:\\]])`,
    "gm",
  );
  for (const m of withoutCode.matchAll(bare)) add(m[1]);
  return out;
}

/**
 * Resolves a path named in a task against main's file list:
 * file (exact, by suffix/basename or with NNNN as digits), dir, ambiguous or missing.
 */
export function resolvePath(token, files) {
  const clean = token.replace(/\/\*+$/, "").replace(/\/$/, "");
  if (files.includes(clean)) return { kind: "file", path: clean };
  const dirFiles = files.filter((f) => f.startsWith(`${clean}/`));
  if (dirFiles.length) return { kind: "dir", path: clean, files: dirFiles };
  let matches = files.filter((f) => f.endsWith(`/${clean}`));
  if (!matches.length && /N{2,}/.test(clean)) {
    const pattern = new RegExp(
      `(?:^|/)${clean
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/N{2,}/g, (n) => `\\d{${n.length}}`)}$`,
    );
    matches = files.filter((f) => pattern.test(f));
  }
  if (matches.length === 1) return { kind: "file", path: matches[0] };
  if (matches.length > 1) return { kind: "ambiguous", path: clean, matches };
  return { kind: "missing", path: clean };
}

// ---------------------------------------------------------------------------------------------
// Exported signatures (a light scanner, not a parser)

const REGEX_PREV = new Set([..."(,=:[!&|?{};+-*%<>~^"]);

function skipString(src, i) {
  const quote = src[i];
  let j = i + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (quote === "`" && c === "$" && src[j + 1] === "{") {
      j = skipBalanced(src, j + 1);
      continue;
    }
    if (c === quote) return j + 1;
    if (c === "\n" && quote !== "`") return j;
    j++;
  }
  return j;
}

function skipRegex(src, i) {
  let j = i + 1;
  let inClass = false;
  while (j < src.length && src[j] !== "\n") {
    const c = src[j];
    if (c === "\\") j += 2;
    else {
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) {
        j++;
        while (/[a-z]/i.test(src[j] ?? "")) j++;
        return j;
      }
      j++;
    }
  }
  return j;
}

function prevSignificant(src, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(src[j])) j--;
  return j >= 0 ? src[j] : "";
}

function isRegexStart(src, i) {
  const prev = prevSignificant(src, i);
  if (prev === "") return true;
  if (REGEX_PREV.has(prev)) return true;
  const before = src.slice(Math.max(0, i - 8), i);
  return /\b(return|typeof|case|in|of)\s*$/.test(before);
}

/** From an opening bracket, the index after its matching close (strings skipped). */
function skipBalanced(src, i) {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === '"' || c === "'" || c === "`") {
      j = skipString(src, j);
      continue;
    }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) {
      depth--;
      if (depth === 0) return j + 1;
    }
    j++;
  }
  return j;
}

/** Removes // and /* *\/ comments, leaving strings, template literals and regexes alone. */
export function stripComments(src) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === "/" && d === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && d === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end < 0 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, "");
      i = stop;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      const j = skipString(src, i);
      out += src.slice(i, j);
      i = j;
      continue;
    }
    if (c === "/" && isRegexStart(out, out.length)) {
      const j = skipRegex(src, i);
      out += src.slice(i, j);
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/**
 * Scans from `i` and stops on the first character at bracket depth 0 for which `stop` is true
 * (strings skipped). Returns that index, or the end of the statement / source.
 */
function scanUntil(src, i, stop) {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === '"' || c === "'" || c === "`") {
      j = skipString(src, j);
      continue;
    }
    if (depth === 0 && stop(c, j)) return j;
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    // A new top-level statement (Prettier output) ends a declaration missing its semicolon.
    if (depth === 0 && c === "\n" && /[A-Za-z@]/.test(src[j + 1] ?? "")) {
      const rest = src.slice(j + 1, j + 12);
      if (!/^(as|satisfies|extends|implements)\b/.test(rest)) return j;
    }
    j++;
  }
  return j;
}

function collapse(text) {
  return text
    .replace(/\s+/g, " ")
    .replace(/,\s*([)\]}>])/g, " $1")
    .replace(/([([<])\s+/g, "$1")
    .replace(/\s+([)\]>])/g, "$1")
    .replace(/= \| /g, "= ")
    .replace(/\s+;/g, ";")
    .replace(/;\s*}/g, " }")
    .replace(/\s+\.(?=[\w$])/g, ".")
    .trim();
}

function truncate(text, max = 200) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${space > max / 2 ? cut.slice(0, space) : cut} …`;
}

function topLevelKeys(objectLiteral) {
  const inner = objectLiteral.trim().slice(1, -1);
  const keys = [];
  let start = 0;
  const parts = [];
  let depth = 0;
  for (let j = 0; j < inner.length; j++) {
    const c = inner[j];
    if (c === '"' || c === "'" || c === "`") {
      j = skipString(inner, j) - 1;
      continue;
    }
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
    else if (c === "," && depth === 0) {
      parts.push(inner.slice(start, j));
      start = j + 1;
    }
  }
  parts.push(inner.slice(start));
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    const key = /^(\.\.\.[\w$.]+|\[[^\]]+\]|["']?[\w$-]+["']?)/.exec(p);
    keys.push(key ? key[1] : "…");
  }
  return keys;
}

function summarizeInitializer(init) {
  const text = collapse(init);
  if (/^(async\s+)?(<[^>]*>\s*)?\(/.test(text) || /^(async\s+)?[\w$]+\s*=>/.test(text)) {
    const arrow = scanUntil(text, 0, (c, j) => c === "=" && text[j + 1] === ">");
    if (arrow < text.length) return `${text.slice(0, arrow).trim()} => …`;
  }
  if (/^(async\s+)?function\b/.test(text)) {
    const body = scanUntil(text, text.indexOf("("), (c, j) => c === "{" && j > 0);
    return `${text.slice(0, body).trim()} …`;
  }
  if (text.length <= 60) return text;
  if (text.startsWith("{")) {
    const end = skipBalanced(text, 0);
    const suffix = text.slice(end).trim();
    return truncate(
      `{ ${topLevelKeys(text.slice(0, end)).join(", ")} }${suffix ? ` ${suffix}` : ""}`,
      160,
    );
  }
  return truncate(text, 60);
}

function functionHeader(src, start) {
  const open = src.indexOf("(", start);
  if (open < 0)
    return src.slice(
      start,
      scanUntil(src, start, (c) => c === ";"),
    );
  const afterParams = skipBalanced(src, open);
  const end = scanUntil(src, afterParams, (c, j) =>
    c === ";" ? true : c === "{" && !":|&<,=(".includes(prevSignificant(src, j)),
  );
  return src.slice(start, end);
}

/** One compact line per top-level export of a TypeScript/JavaScript module. */
export function listExports(source) {
  const src = stripComments(source);
  const out = [];
  for (const m of src.matchAll(/^export\s+/gm)) {
    const start = m.index + m[0].length;
    const head = src.slice(start, start + 80);
    let line;
    if (/^(declare\s+)?(default\s+)?(async\s+)?function\b/.test(head)) {
      line = functionHeader(src, start);
    } else if (/^(declare\s+)?(const|let|var)\s/.test(head)) {
      const eq = scanUntil(
        src,
        start,
        (c, j) => (c === "=" && src[j + 1] !== ">" && src[j - 1] !== "=") || c === ";",
      );
      const left = collapse(src.slice(start, eq));
      if (src[eq] !== "=") line = left;
      else if (/^(declare\s+)?(const|let|var)\s+[\w$]+\s*:/.test(left)) line = left;
      else {
        const end = scanUntil(src, eq + 1, (c) => c === ";");
        line = `${left} = ${summarizeInitializer(src.slice(eq + 1, end))}`;
      }
    } else if (/^(declare\s+)?type\s/.test(head)) {
      line = src.slice(
        start,
        scanUntil(src, start, (c) => c === ";"),
      );
    } else if (/^(declare\s+)?(const\s+)?(interface|enum)\s/.test(head)) {
      const open = scanUntil(src, start, (c) => c === "{");
      line = src.slice(start, skipBalanced(src, open));
    } else if (/^(declare\s+)?(default\s+)?(abstract\s+)?class\b/.test(head)) {
      line = src.slice(
        start,
        scanUntil(src, start, (c) => c === "{"),
      );
    } else {
      line = `export ${src.slice(
        start,
        scanUntil(src, start, (c) => c === ";"),
      )}`;
    }
    out.push(
      truncate(
        collapse(line)
          .replace(/^declare\s+/, "")
          .replace(/;$/, ""),
        160,
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Ports

/** Ports in `ss -ltnH` output (4th column, after the last colon). */
export function parseListeningPorts(output) {
  const ports = new Set();
  for (const line of output.split("\n")) {
    const local = line.trim().split(/\s+/)[3];
    const port = local && Number(local.slice(local.lastIndexOf(":") + 1));
    if (port) ports.add(port);
  }
  return ports;
}

/** First port ≥ start that is not busy, never 3000 (the owner's dev server). */
export function choosePort({ busy, start = 3401 }) {
  for (let port = start; port < 65536; port++) {
    if (port !== 3000 && !busy.has(port)) return port;
  }
  throw new Error("no free port");
}

/** Ports something listens on (ss), or an empty set when ss is missing. */
export function listeningPorts() {
  try {
    return parseListeningPorts(
      execFileSync("ss", ["-ltnH"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }),
    );
  } catch {
    return new Set();
  }
}

// ---------------------------------------------------------------------------------------------
// Agents registry: $(git rev-parse --git-common-dir)/muni-agents.json, shared by all worktrees

/** Adds an agent, or merges the given fields into the one with that name. */
export function addAgent(agents, entry, now = new Date()) {
  const existing = agents.find((a) => a.name === entry.name);
  const merged = { ...(existing ?? { addedAt: now.toISOString() }) };
  for (const [key, value] of Object.entries(entry)) if (value !== undefined) merged[key] = value;
  if (merged.port !== undefined) {
    const holder = agents.find((a) => a.name !== entry.name && a.port === merged.port);
    if (holder) throw new Error(`port ${merged.port} is held by agent ${holder.name}`);
  }
  return existing ? agents.map((a) => (a.name === entry.name ? merged : a)) : [...agents, merged];
}

export function removeAgent(agents, key) {
  return agents.filter((a) => a.name !== key && a.branch !== key);
}

/**
 * Keeps agents whose branch and worktree (when recorded) still exist. An agent with neither
 * recorded (registered by a brief, never bound) is dropped after maxAgeHours.
 */
export function pruneAgents(
  agents,
  { branchExists, pathExists, now = new Date(), maxAgeHours = 24 },
) {
  return agents.filter((a) => {
    if (a.branch && !branchExists(a.branch)) return false;
    if (a.worktree && !pathExists(a.worktree)) return false;
    if (!a.branch && !a.worktree) {
      const age = (now.getTime() - new Date(a.addedAt).getTime()) / 3_600_000;
      if (!(age <= maxAgeHours)) return false;
    }
    return true;
  });
}

function git(args, cwd) {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

export function gitCommonDir(cwd = process.cwd()) {
  return git(["rev-parse", "--path-format=absolute", "--git-common-dir"], cwd);
}

export function registryPath(cwd = process.cwd()) {
  return `${gitCommonDir(cwd)}/muni-agents.json`;
}

export function readRegistry(file) {
  if (!existsSync(file)) return [];
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(data.agents) ? data.agents : [];
  } catch {
    return [];
  }
}

export function writeRegistry(file, agents) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ agents }, null, 2)}\n`);
  renameSync(tmp, file);
}

export function branchExists(branch, cwd = process.cwd()) {
  try {
    git(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`], cwd);
    return true;
  } catch {
    return false;
  }
}

/** The worktree path checked out on a branch, if any. */
export function worktreeOf(branch, cwd = process.cwd()) {
  const porcelain = git(["worktree", "list", "--porcelain"], cwd);
  for (const block of porcelain.split("\n\n")) {
    const path = /^worktree (.+)$/m.exec(block)?.[1];
    const ref = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1];
    if (ref === branch) return path;
  }
  return undefined;
}
