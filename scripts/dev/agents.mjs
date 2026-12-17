#!/usr/bin/env node
// Registry of the muni-dev agents running in parallel: name, port, area, branch, worktree.
// Stored in $(git rev-parse --git-common-dir)/muni-agents.json, shared by every worktree and
// never committed. brief.mjs --name registers its agent here and reads the others from it.
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import {
  addAgent,
  branchExists,
  pruneAgents,
  readRegistry,
  registryPath,
  removeAgent,
  worktreeOf,
  writeRegistry,
} from "./brief-lib.mjs";

const USAGE = `Usage: node scripts/dev/agents.mjs <command> [options]

  add --name <n> [--port <p>] [--area "<text>"] [--branch <b>] [--worktree <dir>]
        Adds an agent, or updates the one with that name (only the fields given). A port held
        by another agent is refused. With --branch, the branch's worktree is found by itself.
  remove <name|branch>
        Drops the agent with that name or branch (after integrating its branch).
  list [--json]
        Prints the agents: name, port, area, branch.
  prune [--max-age-hours <h>]
        Drops agents whose branch or worktree no longer exists, and agents never bound to a
        branch or worktree (registered by brief.mjs only) after <h> hours (default 24).

Registry: <git common dir>/muni-agents.json (shared by all worktrees, never committed).
Example: node scripts/dev/agents.mjs add --name ideas-page --branch worktree-agent-abc123`;

const [command, ...rest] = process.argv.slice(2);
if (!command || command === "-h" || command === "--help") {
  console.log(USAGE);
  process.exit(command ? 0 : 2);
}

const file = registryPath();
const agents = readRegistry(file);

function fail(message) {
  console.error(`agents: ${message}`);
  process.exit(1);
}

function format(agent) {
  const parts = [
    agent.name,
    agent.port ? `port ${agent.port}` : "no port",
    agent.area ? `« ${agent.area} »` : "no area",
    agent.branch ? `branch ${agent.branch}` : "unbound",
  ];
  return parts.join(" · ");
}

switch (command) {
  case "add": {
    const { values } = parseArgs({
      args: rest,
      options: {
        name: { type: "string" },
        port: { type: "string" },
        area: { type: "string" },
        branch: { type: "string" },
        worktree: { type: "string" },
      },
    });
    if (!values.name) fail("add needs --name");
    const port = values.port === undefined ? undefined : Number(values.port);
    if (port !== undefined && !(Number.isInteger(port) && port > 0)) fail("bad --port");
    if (port === 3000) fail("port 3000 is the owner's dev server");
    const worktree = values.worktree ?? (values.branch ? worktreeOf(values.branch) : undefined);
    try {
      const next = addAgent(agents, {
        name: values.name,
        port,
        area: values.area,
        branch: values.branch,
        worktree,
      });
      writeRegistry(file, next);
      console.log(`agents: ${format(next.find((a) => a.name === values.name))}`);
    } catch (error) {
      fail(error.message);
    }
    break;
  }
  case "remove": {
    const key = rest[0];
    if (!key) fail("remove needs a name or branch");
    const next = removeAgent(agents, key);
    if (next.length === agents.length) fail(`no agent named or on branch ${key}`);
    writeRegistry(file, next);
    console.log(`agents: removed ${key} (${next.length} left)`);
    break;
  }
  case "list": {
    if (rest.includes("--json")) console.log(JSON.stringify(agents, null, 2));
    else if (!agents.length) console.log("agents: none registered");
    else for (const agent of agents) console.log(format(agent));
    break;
  }
  case "prune": {
    const { values } = parseArgs({
      args: rest,
      options: { "max-age-hours": { type: "string" } },
    });
    const next = pruneAgents(agents, {
      branchExists: (b) => branchExists(b),
      pathExists: (p) => existsSync(p),
      maxAgeHours: values["max-age-hours"] ? Number(values["max-age-hours"]) : 24,
    });
    const dropped = agents.filter((a) => !next.includes(a)).map((a) => a.name);
    writeRegistry(file, next);
    console.log(
      `agents: pruned ${dropped.length}${dropped.length ? ` (${dropped.join(", ")})` : ""}, ${next.length} left`,
    );
    break;
  }
  default:
    console.error(USAGE);
    process.exit(2);
}
