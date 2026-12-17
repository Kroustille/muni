import { describe, expect, it } from "vitest";

import {
  addAgent,
  choosePort,
  extractPaths,
  extractSpecIds,
  extractTasks,
  findReferences,
  listExports,
  parseListeningPorts,
  parseTaskIds,
  pruneAgents,
  removeAgent,
  resolvePath,
  resolveReference,
  sectionText,
  slugify,
  stripComments,
} from "../../../scripts/dev/brief-lib.mjs";

const TASKS_MD = `# Tasks: Demo (099)

**Task IDs**: **T9901–T9999**.

## Phase 1: Setup

- [x] T9901 [P] Add the keys in \`src/i18n/fr.json\`.
- [ ] T9902 Write the fixtures.

---

## Phase 3: User Story 1 — Note things (P1) 🎯 MVP

**Independent test**: \`demo.spec.ts\`.

- [ ] T9903 [US1] Write e2e \`tests/e2e/demo.spec.ts\` (failing first):
  - first scenario;
  - second scenario.
- [ ] T9904 [P] [US1] Build the drag in \`src/components/ui/\`:
  - pointer events;
  - no new dependency.

  Add a component test, then use it in the section.
- [ ] T9905 [US1] Wire it per [plan § Item fields](plan.md#item-fields-ideas-only). Depends on T9903.

## Phase 4: Polish

- [ ] T9906 Rerun the specs.
`;

const PLAN_MD = `# Implementation Plan: Demo

## Summary

Short.

## Release 2 — data

### Item fields (ideas only)

- \`projectId\`: text.

\`\`\`ts
# not a heading
\`\`\`

### Migration (\`NNNN_demo\`, 0031 today)

Body.

## Release 2 — days of progress

Days.

---

## Testing strategy

Tests.
`;

describe("parseTaskIds", () => {
  it("expands ranges (hyphen and en dash) and lists, keeping order and padding", () => {
    expect(parseTaskIds("T2418-T2420,T2430")).toEqual(["T2418", "T2419", "T2420", "T2430"]);
    expect(parseTaskIds("T001–T003")).toEqual(["T001", "T002", "T003"]);
    expect(parseTaskIds("T5, T7 T6")).toEqual(["T5", "T7", "T6"]);
  });

  it("drops duplicates and refuses malformed or reversed ranges", () => {
    expect(parseTaskIds("T1-T2,T2")).toEqual(["T1", "T2"]);
    expect(() => parseTaskIds("T5-T3")).toThrow(/range/);
    expect(() => parseTaskIds("foo")).toThrow(/task id/);
  });
});

describe("extractTasks", () => {
  it("returns each task verbatim with its sub-bullets and indented paragraphs", () => {
    const { tasks, missing } = extractTasks(TASKS_MD, ["T9904", "T9903"]);
    expect(missing).toEqual([]);
    expect(tasks.map((t) => t.id)).toEqual(["T9903", "T9904"]);
    expect(tasks[0].text).toBe(
      "- [ ] T9903 [US1] Write e2e `tests/e2e/demo.spec.ts` (failing first):\n  - first scenario;\n  - second scenario.",
    );
    expect(tasks[1].text).toContain("  - no new dependency.\n\n  Add a component test");
    expect(tasks[1].text.endsWith("use it in the section.")).toBe(true);
  });

  it("gives the phase heading, its independent test and the stories", () => {
    const { tasks } = extractTasks(TASKS_MD, ["T9901", "T9905", "T9906"]);
    expect(tasks[0].phase).toBe("Phase 1: Setup");
    expect(tasks[0].independentTest).toBeNull();
    expect(tasks[1].phase).toBe("Phase 3: User Story 1 — Note things (P1) 🎯 MVP");
    expect(tasks[1].independentTest).toBe("`demo.spec.ts`.");
    expect(tasks[1].stories).toEqual(["US1"]);
    expect(tasks[2].text).toBe("- [ ] T9906 Rerun the specs.");
  });

  it("reports ids not found", () => {
    expect(extractTasks(TASKS_MD, ["T9901", "T9950"]).missing).toEqual(["T9950"]);
  });
});

describe("headings and references", () => {
  it("slugifies like GitHub", () => {
    expect(slugify("Release 1 — tolerant item reader")).toBe("release-1--tolerant-item-reader");
    expect(slugify("Item fields (ideas only)")).toBe("item-fields-ideas-only");
    expect(slugify("Migration (`NNNN_demo`, 0031 today)")).toBe("migration-nnnn_demo-0031-today");
  });

  it("finds anchors and « § » mentions", () => {
    const refs = findReferences(
      "per [plan § Item fields](plan.md#item-fields-ideas-only); see plan § Days of progress, and spec.md#clarifications",
    );
    expect(refs).toEqual([
      { file: "plan.md", anchor: "item-fields-ideas-only" },
      { file: "spec.md", anchor: "clarifications" },
      { file: "plan.md", mention: "Item fields" },
      { file: "plan.md", mention: "Days of progress" },
    ]);
  });

  it("resolves an anchor or a mention to its heading, path and text, ignoring fenced code", () => {
    const byAnchor = resolveReference(PLAN_MD, {
      file: "plan.md",
      anchor: "item-fields-ideas-only",
    });
    expect(byAnchor?.path).toEqual(["Release 2 — data", "Item fields (ideas only)"]);
    expect(byAnchor?.body).toContain("`projectId`: text.");
    expect(byAnchor?.body).toContain("# not a heading");
    expect(byAnchor?.body).not.toContain("Migration");

    expect(resolveReference(PLAN_MD, { file: "plan.md", mention: "Testing" })?.heading).toBe(
      "Testing strategy",
    );
    expect(
      resolveReference(PLAN_MD, { file: "plan.md", mention: "Days of progress" })?.heading,
    ).toBe("Release 2 — days of progress");
    expect(resolveReference(PLAN_MD, { file: "plan.md", mention: "Nowhere" })).toBeNull();
  });

  it("gives a section's whole span, children included", () => {
    const section = sectionText(PLAN_MD, "release-2--data");
    expect(section?.body).toContain("Item fields");
    expect(section?.body).toContain("Migration");
    expect(section?.body).not.toContain("Days.");
  });

  it("drops a section's trailing rule", () => {
    expect(sectionText(PLAN_MD, "release-2--days-of-progress")?.body).toBe("Days.");
  });

  it("finds FR, SC and story ids", () => {
    expect(extractSpecIds("FR-014 and SC-004, again FR-014; [US2]")).toEqual(["FR-014", "SC-004"]);
  });
});

describe("paths", () => {
  const files = [
    "src/domain/item.ts",
    "src/components/ui/button.tsx",
    "src/components/ui/sheet.tsx",
    "src/components/code-projects/project-row.tsx",
    "db/migrations/0031_project_ideas.ts",
    "tests/e2e/demo.spec.ts",
    "next.config.ts",
    "a/index.ts",
    "b/index.ts",
  ];

  it("extracts backticked and bare repo paths, skipping routes and code", () => {
    expect(
      extractPaths(
        "Edit `src/domain/item.ts` and src/app/[id]/page.tsx. Route `/projects/{id}`, `pages-${BUILD_ID}`, `project-row.tsx`, `plan.md`, `isFreeIdea`.",
      ),
    ).toEqual(["src/domain/item.ts", "project-row.tsx", "src/app/[id]/page.tsx"]);
  });

  it("resolves exact paths, basenames, directories and NNNN placeholders against main", () => {
    expect(resolvePath("src/domain/item.ts", files)).toEqual({
      kind: "file",
      path: "src/domain/item.ts",
    });
    expect(resolvePath("project-row.tsx", files)).toEqual({
      kind: "file",
      path: "src/components/code-projects/project-row.tsx",
    });
    expect(resolvePath("src/components/ui/", files)).toEqual({
      kind: "dir",
      path: "src/components/ui",
      files: ["src/components/ui/button.tsx", "src/components/ui/sheet.tsx"],
    });
    expect(resolvePath("db/migrations/NNNN_project_ideas.ts", files)).toEqual({
      kind: "file",
      path: "db/migrations/0031_project_ideas.ts",
    });
    expect(resolvePath("index.ts", files)).toEqual({
      kind: "ambiguous",
      path: "index.ts",
      matches: ["a/index.ts", "b/index.ts"],
    });
    expect(resolvePath("src/domain/new-thing.ts", files)).toEqual({
      kind: "missing",
      path: "src/domain/new-thing.ts",
    });
  });
});

describe("listExports", () => {
  it("lists one compact line per export", () => {
    const source = `import { z } from "zod";
// export function commented(): void {}
/* export const hidden = 1; */
export function plain(a: string, b = "{"): number {
  return 1;
}
export async function multi(
  input: { readonly id: string },
  deps: Deps,
): Promise<{ ok: true }> {
  return { ok: true };
}
export const LIMIT = 200;
export const typed: ReadonlyMap<string, number> = new Map();
export const arrow = async (id: string): Promise<void> => {
  await run(id);
};
export const BIG = {
  a: 1,
  b: 2,
  c: "a very long string that makes this initializer much longer than sixty characters",
};
export type Result =
  | { readonly status: "ok" }
  | { readonly status: "not_found" };
export interface Port {
  load(id: string): Promise<Item>;
}
export default function Page() {
  return null;
}
export { a, b as c } from "./x";
const re = /["'{]/g;
export class Store<T> extends Base {
  x = 1;
}
export const schema = z
  .strictObject({ id: z.string() })
  .strict();
`;
    expect(listExports(source)).toEqual([
      'function plain(a: string, b = "{"): number',
      "async function multi(input: { readonly id: string }, deps: Deps): Promise<{ ok: true }>",
      "const LIMIT = 200",
      "const typed: ReadonlyMap<string, number>",
      "const arrow = async (id: string): Promise<void> => …",
      "const BIG = { a, b, c }",
      'type Result = { readonly status: "ok" } | { readonly status: "not_found" }',
      "interface Port { load(id: string): Promise<Item> }",
      "default function Page()",
      'export { a, b as c } from "./x"',
      "class Store<T> extends Base",
      "const schema = z.strictObject({ id: z.string() }).strict()",
    ]);
  });

  it("strips comments but keeps strings and regexes intact", () => {
    expect(stripComments('const a = "//x"; // gone\nconst r = /\\/\\//; /* gone */')).toBe(
      'const a = "//x"; \nconst r = /\\/\\//; ',
    );
  });
});

describe("ports", () => {
  it("parses ss -ltnH output", () => {
    const out = [
      "LISTEN 0      511          *:3000          *:*",
      "LISTEN 0      511    0.0.0.0:3401    0.0.0.0:*",
      "LISTEN 0      4096      [::]:5432       [::]:*",
      "LISTEN 0      511  127.0.0.1:8025    0.0.0.0:*",
    ].join("\n");
    expect([...parseListeningPorts(out)].sort()).toEqual([3000, 3401, 5432, 8025]);
  });

  it("picks the first free port from 3401, never 3000", () => {
    expect(choosePort({ busy: new Set() })).toBe(3401);
    expect(choosePort({ busy: new Set([3401, 3402, 3404]) })).toBe(3403);
    expect(choosePort({ busy: new Set(), start: 2999 })).toBe(2999);
    expect(choosePort({ busy: new Set([2999]), start: 2999 })).toBe(3001);
  });
});

describe("registry", () => {
  const now = new Date("2026-12-17T10:00:00Z");

  it("adds, merges by name and refuses a port held by another agent", () => {
    let agents = addAgent([], { name: "a", port: 3401, area: "page" }, now);
    agents = addAgent(agents, { name: "a", branch: "worktree-a" }, now);
    expect(agents).toEqual([
      { name: "a", port: 3401, area: "page", branch: "worktree-a", addedAt: now.toISOString() },
    ]);
    expect(() => addAgent(agents, { name: "b", port: 3401, area: "x" }, now)).toThrow(/3401.*a/);
  });

  it("removes by name or branch", () => {
    const agents = [
      { name: "a", port: 3401, area: "x", branch: "wa", addedAt: "" },
      { name: "b", port: 3402, area: "y", addedAt: "" },
    ];
    expect(removeAgent(agents, "wa").map((a) => a.name)).toEqual(["b"]);
    expect(removeAgent(agents, "b").map((a) => a.name)).toEqual(["a"]);
  });

  it("prunes entries whose branch or worktree is gone, and stale unbound ones", () => {
    const agents = [
      { name: "live", port: 3401, area: "", branch: "b1", addedAt: now.toISOString() },
      { name: "gone-branch", port: 3402, area: "", branch: "b2", addedAt: now.toISOString() },
      { name: "gone-tree", port: 3403, area: "", worktree: "/nope", addedAt: now.toISOString() },
      { name: "fresh", port: 3404, area: "", addedAt: "2026-12-17T09:00:00Z" },
      { name: "stale", port: 3405, area: "", addedAt: "2026-12-15T09:00:00Z" },
    ];
    const kept = pruneAgents(agents, {
      branchExists: (b: string) => b === "b1",
      pathExists: () => false,
      now,
      maxAgeHours: 24,
    });
    expect(kept.map((a) => a.name)).toEqual(["live", "fresh"]);
  });
});
