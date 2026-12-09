---
name: muni-orchestrate
description: How to run a Muni development step with parallel muni-dev agents. Covers splitting work by area, ports and interfaces, launching worktree agents, then integrating, verifying and pushing each branch with the repo scripts. Use when the owner asks to build a spec phase or several features at once.
---

# Orchestrating Muni development

The owner wants requests delegated to subagents, then verified and integrated by the orchestrator. Work is pushed **straight to `main`**; never open a PR. Each commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## 1. Split the step

- Read the spec phase (`specs/NNN-*/tasks.md`, its "Dependencies & order", the contracts).
- Cut it into **areas that own disjoint files**: application folder, component folder, routes, e2e specs.
- Two to five agents is the sweet spot. More agents means more merge conflicts and more usage, and a usage limit stops all agents at once.
- Where one area needs another's piece that doesn't exist yet, **fix the interface in the prompt** so nobody waits:
  - an exported component or function name and its signature;
  - or a placeholder slot the orchestrator swaps after merging;
  - or an injected port left unwired.
- Name the shared files and the "small additive edits only" rule: `fr.json`, `src/composition/client.ts`, `tests/e2e/list-helpers.ts`, `src/components/ui/*`.

## 2. Launch

- Use `Agent` with `subagent_type: "muni-dev"`, `isolation: "worktree"` and `run_in_background: true`.
- `muni-dev` already knows the stack, the scripts and the finish checklist. The prompt only gives:
  - the task: spec, task ids, FRs and SCs, and what "done" looks like for the user;
  - a **port**: one per agent, from 3401 upwards, never 3000;
  - its **area** and the files it must not touch;
  - the interfaces with the other agents;
  - the screenshot directory, outside the repo (e.g. the session scratchpad).
- If agents get stopped by a usage limit, their worktrees keep the work. Resume each one with `SendMessage` and ask it to commit more often.
- When something lands on `main` that a running agent needs (a use case, a helper, a removed component), tell that agent with `SendMessage`: what changed, the exact signatures, and "rebase before your final commit".

## 3. Integrate each finished branch

1. **Read the report critically.** Check for files touched outside the area, deviations, and anything left "to wire".
2. **Skim the diff:**
   - `git diff --stat main...<branch>`;
   - `src/composition/*`, `src/components/ui/*` and any security-sensitive code (server fetches, auth, routes);
   - a grep for `fetch(`, `http`, `innerHTML`, `dangerously`, `eval`.
3. **Look at the agent's screenshots** with `Read`. Fix small visible defects yourself after merging, rather than sending the work back.
4. **Merge and verify:** `scripts/integrate-branch.sh <branch>`.
   - It fast-forwards or cherry-picks the branch.
   - It runs typecheck, lint, Prettier on the changed files, tests in local TZ and UTC with automatic reruns of flaky files, and the build.
   - It then pushes and removes the worktree.
   - Run it from the main checkout, on `main`. Exit codes: 0 green, 1 a check failed, 2 a precondition failed, 3 conflict, 4 push rejected.
   - On a conflict (3), resolve it, `git add`, then run `scripts/integrate-branch.sh --continue`.
   - On a red check (1), main holds the merge locally, unpushed. Commit a fix, or send it back to the agent, then run `--continue`.
   - FLAKY means a file failed, then passed alone. Note which ones, and don't treat them as failures.
5. **Do the wiring the report asks for**, for example swapping a slot for the real component. Then run `scripts/integrate-branch.sh --checks-only` and commit.
6. **Verify in the real app** after the last branch of a step:
   - `scripts/dev/e2e.sh <port> <specs of the step…> --stop`;
   - `scripts/dev/serve.sh start <port> --prod --build`;
   - `node scripts/dev/shoot.mjs --port <port> --out <dir> <routes…>`;
   - look at the result, then `scripts/dev/serve.sh stop <port>`.
   - Apply any new migration to the dev DB with `yarn migrate:up` only once no running agent still lacks it.

## 4. Report to the owner

Write in French, plain language, user-visible changes first. Then cover:
- what was verified, and how;
- what was not;
- the deviations;
- what's next.

End with the `wrap_up` box asking whether to chain the next step.
