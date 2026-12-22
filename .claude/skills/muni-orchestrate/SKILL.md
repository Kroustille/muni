---
name: muni-orchestrate
description: How to run a Muni development step with parallel muni-dev agents. Covers splitting work by area, interfaces first, generated briefs (brief.mjs), launching worktree agents, then integrating branches in batches, verifying only what changed and pushing. Use when the owner asks to build a spec phase or several features at once.
---

# Orchestrating Muni development

The owner wants requests delegated to subagents, then verified and integrated by the orchestrator. Work is pushed **straight to `main`**; never open a PR. Each commit ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Speed rules** (the owner asked for them, 2026-12-17):
- **CI is the wide net** (everything in 5 minutes, nothing deploys while red). Agents run the specs they wrote and the quick checks; the full checks run once, in `integrate-branch.sh`; the full e2e runs once, in CI. Never ask an agent for `--affected` sweeps, reruns of neighbouring specs, A/B timings or `--repeat-each`, unless the task is about flakiness or performance.
- **Unblock early**: ask for the first usable commit (types, signatures, wiring) and launch the agents that wait for it on that commit, while its author goes on verifying.
- **Small areas**: an agent that would need more than about 20 minutes is two agents. Give long verifications (accessibility, two devices, screenshots) to an agent of their own, after the push.
- **A red CI costs less than a wide local run**: fix forward from its log.
- Never repeat in a brief what `muni-dev` already knows (stack, scripts, shared files, finish checklist, report format). The brief is generated; add only what the generator can't know.
- Integrate finished branches **in batches**, one push per batch: every push cancels the CI run in progress.

## 1. Split the step

- Read the spec phase (`specs/NNN-*/tasks.md`, its "Dependencies & order", the contracts).
- Cut it into **areas that own disjoint files**: application folder, component folder, routes, e2e specs. Two to five agents; a usage limit stops all of them at once.
- **Interfaces first, so stories don't wait for the foundation.** When stories depend on a foundation phase (use cases, domain fields, ports), launch first a short agent (5–10 min) that writes only the types, the use-case signatures and the stubs (throwing `not implemented`) and commits them. Integrate it at once; then launch the foundation implementation and the story agents **in parallel**, all against those signatures.
- Where an interface still can't be fixed, give the agent a placeholder slot or an injected port, and wire it after merging.

## 2. Brief and launch

1. Generate each brief:
   ```
   node scripts/dev/brief.mjs <spec> <tasks> --area "<what this agent owns>" --name <label> --port auto --shots "$SCRATCHPAD/<label>"
   ```
   It prints the tasks verbatim, the plan/spec sections they cite, the exports already on `main` for every file they name, the files to create, a free port, the other registered agents' areas, and the closing rules. Add to it only:
   - the **interfaces** with agents running alongside (exact names and signatures);
   - the **owner's decisions** from this conversation that the spec doesn't hold yet;
   - what "done" looks like for the user, in one or two lines.
2. Launch with `Agent`, `subagent_type: "muni-dev"`, `isolation: "worktree"`, `run_in_background: true`, the brief as the prompt.
3. Once the worktree exists, attach its branch: `node scripts/dev/agents.mjs add --name <label> --branch <worktree-branch>`. `agents.mjs list` shows who holds which port and area.
4. Small fixes (one screen, one bug) go to a muni-dev agent too, but with a short hand-written brief; consider a cheaper `model` for them.
- If agents get stopped by a usage limit, their worktrees keep the work. Resume each one with `SendMessage` and ask it to commit more often.
- When something lands on `main` that a running agent needs, tell that agent with `SendMessage`: what changed, the exact signatures, and "rebase before your final commit".

## 3. Integrate

1. **Read each report critically:** files touched outside the area, deviations, anything left "to wire".
2. **Skim each diff:** `git diff --stat main...<branch>`; `src/composition/*`, `src/components/ui/*` and anything security-sensitive (server fetches, auth, routes, the service worker, CI); grep for `fetch(`, `http`, `innerHTML`, `dangerously`, `eval`.
3. **Look at the agent's screenshots** with `Read`. Fix small visible defects yourself after merging.
4. **Merge the finished branches together:** `scripts/integrate-branch.sh <b1> [<b2> …]`, from the main checkout on `main`. It merges them in order (fast-forward or cherry-pick), runs the full checks once (typecheck, lint, Prettier, vitest in local TZ and UTC with flaky reruns, build), pushes once, then removes every worktree and branch.
   - Exit codes: 0 green, 1 a check failed, 2 a precondition failed, 3 conflict, 4 push rejected.
   - On a conflict (3), resolve, `git add`, then `scripts/integrate-branch.sh --continue`: it merges the remaining branches too.
   - On a red check (1), main holds the merge locally, unpushed. Commit a fix or send it back, then `--continue`.
   - FLAKY means a file failed, then passed alone. Note it; it isn't a failure.
   - Wait for running CI before pushing only when its result matters (a deploy you need to check).
   - Then `node scripts/dev/agents.mjs remove <branch>` (or `prune`).
5. **Do the wiring the reports ask for**, then `scripts/integrate-branch.sh --checks-only` and commit.
6. **Verify in the real app** after the last batch of a step:
   - `scripts/dev/e2e.sh <port> <the step's own specs> --stop` (CI has already run the rest);
   - `scripts/dev/serve.sh start <port> --prod --build-if-stale`, `node scripts/dev/shoot.mjs --port <port> --out <dir> <routes…>`, look, then `scripts/dev/serve.sh stop <port>`;
   - apply a new migration to the dev DB with `yarn migrate:up` only once no running agent still lacks it.
7. **CI:** the full e2e suite runs there. The `perf` job is advisory: a red `perf` doesn't block the deploy, but read its numbers and report a budget miss to the owner.

## 4. Report to the owner

Write in French, plain language, user-visible changes first. Then cover:
- what was verified, and how;
- what was not;
- the deviations;
- what's next.

End with the `wrap_up` box asking whether to chain the next step.
