#!/usr/bin/env node
// Writes a muni-dev agent's brief from a spec's tasks.md: the tasks verbatim, the spec/plan
// sections they cite, what already exists on main (exported signatures), the files to create,
// a free port, a screenshots directory and the other agents running alongside.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parseArgs } from "node:util";

import {
  addAgent,
  choosePort,
  extractPaths,
  extractSpecIds,
  extractTasks,
  findReferences,
  gitCommonDir,
  listeningPorts,
  listExports,
  parseTaskIds,
  readRegistry,
  registryPath,
  resolvePath,
  resolveReference,
  specIdLine,
  userStorySection,
  writeRegistry,
} from "./brief-lib.mjs";

const USAGE = `Usage: node scripts/dev/brief.mjs <spec> <tasks> [options]

  <spec>    a spec number (024), directory name (024-idees-projets) or path (specs/024-…)
  <tasks>   task ids and ranges: T2418-T2426,T2430 (hyphen or en dash)

Options:
  --area "<text>"     the area the agent owns (shown to it, stored in the registry)
  --port auto|<n>     auto (default): first port ≥ 3401, never 3000, neither listening nor
                      held in the agents registry; a --name already registered keeps its port
  --shots <dir>       screenshots directory (default $MUNI_SCRATCHPAD/shots/<name>, else
                      \${TMPDIR:-/tmp}/muni-shots/<name>)
  --name <label>      the agent's name: registers it (scripts/dev/agents.mjs) with its port
                      and area; also names the brief file
  --base <ref>        what "already on main" is read from (default main)
  --max-lines <n>     cited sections up to n lines are quoted, longer ones only named (60)

Prints the brief (markdown) on stdout and writes it to <git common dir>/muni-briefs/<name>.md
(path on stderr). Example:
  node scripts/dev/brief.mjs 024 T2418-T2422 --area "project page section" --name ideas-page`;

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    area: { type: "string" },
    port: { type: "string", default: "auto" },
    shots: { type: "string" },
    name: { type: "string" },
    base: { type: "string", default: "main" },
    "max-lines": { type: "string", default: "60" },
    help: { type: "boolean", short: "h" },
  },
});
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}
if (positionals.length !== 2) {
  console.error(USAGE);
  process.exit(2);
}

function die(message) {
  console.error(`brief: ${message}`);
  process.exit(1);
}

const git = (args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });

const root = git(["rev-parse", "--show-toplevel"]).trim();
const maxLines = Number(opts["max-lines"]);

// --- Spec directory -------------------------------------------------------------------------
function findSpecDir(arg) {
  const direct = arg.startsWith("specs/") ? arg.replace(/\/$/, "") : `specs/${arg}`;
  if (existsSync(join(root, direct, "tasks.md"))) return direct;
  const prefix = arg.replace(/^specs\//, "").replace(/\/$/, "");
  const match = readdirSync(join(root, "specs")).filter(
    (d) => d === prefix || d.startsWith(`${prefix.padStart(3, "0")}-`),
  );
  if (match.length !== 1) die(`no single spec directory for « ${arg} » (${match.length} found)`);
  return `specs/${match[0]}`;
}

const specDir = findSpecDir(positionals[0]);
const specNumber = /specs\/(\d+)/.exec(specDir)?.[1] ?? specDir;
const readSpecFile = (file) => {
  const path = join(root, specDir, file);
  return existsSync(path) ? readFileSync(path, "utf8") : null;
};
const tasksMd = readSpecFile("tasks.md");
if (!tasksMd) die(`${specDir}/tasks.md not found`);
const specMd = readSpecFile("spec.md") ?? "";

let ids;
try {
  ids = parseTaskIds(positionals[1]);
} catch (error) {
  die(error.message);
}
const { tasks, missing } = extractTasks(tasksMd, ids);
if (!tasks.length) die(`none of ${ids.join(", ")} is in ${specDir}/tasks.md`);
if (missing.length) console.error(`brief: not in tasks.md, skipped: ${missing.join(", ")}`);

const specTitle =
  /^#\s+(.*)$/m
    .exec(specMd)?.[1]
    ?.replace(/^Feature Specification:\s*/, "")
    .trim() ?? specDir;
const label = opts.name ?? `${specNumber}-${tasks[0].id}`;

// Everything the tasks say, independent tests included.
const taskText = [
  ...tasks.map((t) => t.text),
  ...new Set(tasks.map((t) => t.independentTest).filter(Boolean)),
].join("\n");

// --- Sections to read -----------------------------------------------------------------------
function shiftHeadings(body, minLevel = 4) {
  const levels = [...body.matchAll(/^(#{1,6})\s/gm)].map((m) => m[1].length);
  if (!levels.length) return body;
  const shift = Math.max(0, minLevel - Math.min(...levels));
  return body.replace(
    /^(#{1,6})(\s)/gm,
    (_, h, s) => `${"#".repeat(Math.min(6, h.length + shift))}${s}`,
  );
}

const reads = [];
const seenSections = new Set();
function addSection(file, section, how) {
  const key = `${file}#${section.slug}`;
  if (seenSections.has(key)) return;
  seenSections.add(key);
  reads.push({ file, section, how });
}
const unresolved = [];
for (const ref of findReferences(taskText)) {
  const file = ref.file.startsWith("specs/") ? ref.file : posix.join(specDir, ref.file);
  const path = join(root, file);
  const md = existsSync(path) ? readFileSync(path, "utf8") : null;
  const section = md && resolveReference(md, ref);
  if (section) addSection(file, section, ref.anchor ? `#${ref.anchor}` : `§ ${ref.mention}`);
  else unresolved.push(`${file}${ref.anchor ? `#${ref.anchor}` : ` § ${ref.mention}`}`);
}
for (const story of [...new Set(tasks.flatMap((t) => t.stories))]) {
  const section = userStorySection(specMd, story);
  if (section) addSection(`${specDir}/spec.md`, section, story);
}
const requirementLines = extractSpecIds(taskText)
  .map((id) => specIdLine(specMd, id))
  .filter(Boolean);

// --- Files ----------------------------------------------------------------------------------
let baseFiles = [];
let baseSha = "";
try {
  baseFiles = git(["ls-tree", "-r", "--name-only", opts.base]).split("\n").filter(Boolean);
  baseSha = git(["rev-parse", "--short", opts.base]).trim();
} catch {
  die(`cannot read ref ${opts.base}`);
}

const MAX_EXPORTS = 40;
const CODE = /\.(tsx?|mts|cts|mjs|cjs|jsx?)$/;
function describeFile(path) {
  const source = git(["show", `${opts.base}:${path}`]);
  const lines = source.split("\n").length;
  if (/\.(test|spec)\.[cm]?[jt]sx?$/.test(path)) {
    const count = [...source.matchAll(/\b(?:it|test)(?:\.(?:only|skip|fixme))?\(\s*["'`]/g)].length;
    return {
      header: `${lines} lines, test file, ${count} ${count === 1 ? "test" : "tests"}`,
      exports: [],
    };
  }
  if (CODE.test(path)) {
    const exports = listExports(source);
    return { header: `${lines} lines${exports.length ? "" : ", no exports"}`, exports };
  }
  return { header: `${lines} lines`, exports: [] };
}

const existing = [];
const toCreate = [];
const ambiguous = [];
for (const token of extractPaths(taskText)) {
  const resolved = resolvePath(token, baseFiles);
  if (resolved.kind === "missing") {
    toCreate.push(token.includes("/") ? token : `${token} (no directory named in the task)`);
  } else if (resolved.kind === "ambiguous") {
    ambiguous.push(resolved);
  } else if (!existing.some((e) => e.path === resolved.path)) {
    existing.push({ ...resolved, token });
  }
}
// Files the quoted sections name, when they exist on main (new ones stay the tasks' call).
const quoted = (section) => section.endLine - section.startLine < maxLines && section.body;
for (const { section } of reads.filter((r) => quoted(r.section))) {
  for (const token of extractPaths(section.body)) {
    const resolved = resolvePath(token, baseFiles);
    if (resolved.kind !== "file" || existing.some((e) => e.path === resolved.path)) continue;
    existing.push({ ...resolved, token, cited: true });
  }
}

// --- Port, screenshots, registry ------------------------------------------------------------
const registryFile = registryPath();
let agents = readRegistry(registryFile);
const self = opts.name ? agents.find((a) => a.name === opts.name) : undefined;
const others = agents.filter((a) => a.name !== opts.name);
let port;
if (opts.port === "auto") {
  port =
    self?.port ??
    choosePort({
      busy: new Set([...listeningPorts(), ...others.map((a) => a.port).filter(Boolean)]),
    });
} else {
  port = Number(opts.port);
  if (!Number.isInteger(port) || port <= 0) die(`bad --port ${opts.port}`);
  if (port === 3000) die("port 3000 is the owner's dev server");
  const holder = others.find((a) => a.port === port);
  if (holder) die(`port ${port} is held by agent ${holder.name} (scripts/dev/agents.mjs list)`);
}
const shots =
  opts.shots ??
  (process.env.MUNI_SCRATCHPAD
    ? join(process.env.MUNI_SCRATCHPAD, "shots", label)
    : join(process.env.TMPDIR || "/tmp", "muni-shots", label));

if (opts.name) {
  agents = addAgent(agents, { name: opts.name, port, area: opts.area });
  writeRegistry(registryFile, agents);
}

// --- Render ---------------------------------------------------------------------------------
const out = [];
const push = (...lines) => out.push(...lines);
const idList = tasks.map((t) => t.id);
push(`# Brief: ${specNumber} ${specTitle}, ${idList.join(", ")}`, "");
if (opts.area) push(`**Your area**: ${opts.area}`, "");

push(
  "## Task",
  "",
  `Spec: **${specTitle}** (\`${specDir}/\`). Base: \`${opts.base}\` at ${baseSha}.`,
  "",
);
let phase;
for (const task of tasks) {
  if (task.phase !== phase) {
    phase = task.phase;
    if (phase) push(`### ${phase}`, "");
    if (task.independentTest) push(`**Independent test**: ${task.independentTest}`, "");
  }
  push(task.text, "");
}

if (reads.length || requirementLines.length || unresolved.length) {
  push("## Read", "");
  for (const { file, section, how } of reads) {
    const where = `${file}#${section.slug}`;
    const title = `${file} › ${section.path.join(" › ")}`;
    const size = section.endLine - section.startLine;
    if (quoted(section)) {
      push(
        `### ${title}`,
        "",
        `(${how}; \`${where}\`, lines ${section.startLine}–${section.endLine})`,
        "",
      );
      push(shiftHeadings(section.body), "");
    } else {
      push(
        `### ${title}`,
        "",
        `(${how}; \`${where}\`, lines ${section.startLine}–${section.endLine}, ${size} lines: read it there)`,
      );
      if (section.children.length) push("", `Subsections: ${section.children.join(" · ")}`);
      push("");
    }
  }
  if (requirementLines.length) {
    push(`### ${specDir}/spec.md › requirements cited`, "", ...requirementLines, "");
  }
  if (unresolved.length) push(`Not resolved (look them up): ${unresolved.join(", ")}`, "");
}

push("## Already on main", "");
if (!existing.length && !ambiguous.length) push("Nothing the tasks name exists yet.", "");
for (const entry of existing) {
  if (entry.kind === "dir") {
    const names = entry.files.map((f) => f.slice(entry.path.length + 1));
    const shown = names.slice(0, 40).join(", ");
    push(
      `- \`${entry.path}/\`: directory, ${names.length} files: ${shown}${names.length > 40 ? ", …" : ""}`,
    );
    continue;
  }
  const { header, exports } = describeFile(entry.path);
  const alias = entry.cited
    ? " (cited in Read)"
    : entry.token !== entry.path
      ? ` (named \`${entry.token}\`)`
      : "";
  push(`- \`${entry.path}\`${alias}: ${header}`);
  if (exports.length) {
    const shown = exports.slice(0, MAX_EXPORTS).map((e) => `  ${e}`);
    if (exports.length > MAX_EXPORTS)
      shown.push(`  // … ${exports.length - MAX_EXPORTS} more exports`);
    push("", "  ```ts", ...shown, "  ```");
  }
}
for (const entry of ambiguous) {
  push(
    `- \`${entry.path}\`: several files match: ${entry.matches.map((m) => `\`${m}\``).join(", ")}`,
  );
}
push("");

push("## Files to create", "");
push(
  ...(toCreate.length
    ? toCreate.map(
        (p) =>
          `- \`${p.replace(/ \(.*$/, "")}\`${p.includes(" (") ? p.slice(p.indexOf(" (")) : ""}`,
      )
    : ["None named by the tasks."]),
  "",
);

push(
  "## Port",
  "",
  `**${port}**. Use only this port (\`scripts/dev/serve.sh start ${port}\`, \`scripts/dev/e2e.sh ${port} …\`). Never 3000: it is the owner's dev server.`,
  "",
  "## Screenshots",
  "",
  `\`${shots}\` (\`node scripts/dev/shoot.mjs --port ${port} --out ${shots} <routes…>\`). Look at every image.`,
  "",
);

push("## Running alongside", "");
if (!others.length) push("No other agent is registered.", "");
else {
  for (const agent of others) {
    push(
      `- **${agent.name}**: ${agent.area ?? "area not given"}; port ${agent.port ?? "none"}${agent.branch ? `; branch \`${agent.branch}\`` : ""}`,
    );
  }
  push(
    "",
    "Don't touch those files; their areas belong to the agents above. Shared files (`fr.json`, `client.ts`, the UI kit) take small additive edits only.",
    "",
  );
}

push(
  "## Closing",
  "",
  `Commit per task, the first usable piece early (others may wait for it). Before reporting: \`scripts/integrate-branch.sh --checks-only --quick --base main\`, one green run of the e2e specs you wrote or changed (\`scripts/dev/e2e.sh ${port} <spec…> --stop\`), then rebase on main. Do NOT push, tick \`tasks.md\`, nor run the full checks or a wide e2e run: the orchestrator does the first when integrating, CI the second in 5 minutes.`,
);

const brief = `${out
  .join("\n")
  .replace(/\n{3,}/g, "\n\n")
  .trimEnd()}\n`;
const briefDir = join(gitCommonDir(), "muni-briefs");
mkdirSync(briefDir, { recursive: true });
const briefFile = join(briefDir, `${label.replace(/[^\w.-]+/g, "-")}.md`);
writeFileSync(briefFile, brief);
process.stdout.write(brief);
console.error(
  `brief: ${briefFile} (port ${port}${opts.name ? `, registered as ${opts.name}` : ""})`,
);
