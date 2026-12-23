import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  type AffectedMap,
  areasOf,
  capSelection,
  expandSpecPatterns,
  formatSelection,
  globToRegExp,
  importClosure,
  importTargets,
  segmentWords,
  selectAffectedSpecs,
} from "../../../scripts/dev/affected-specs.mjs";

/** `scripts/dev/e2e.sh --affected`: which Playwright specs a change runs, and why. */

const spec = (body = "") => `import { test } from "@playwright/test";\n${body}`;

const SOURCES: Record<string, string> = {
  "tests/e2e/auth.spec.ts": spec(),
  "tests/e2e/navigation.spec.ts": spec(),
  "tests/e2e/today.spec.ts": spec(`import { seed } from "./today-helpers";`),
  "tests/e2e/code-projects-today.spec.ts": spec(`import { open } from "./code-projects-helpers";`),
  "tests/e2e/code-projects-a11y.spec.ts": spec(`import { open } from "./code-projects-helpers";`),
  "tests/e2e/memories-souvenirs.spec.ts": spec(`import fr from "../../src/i18n/fr.json";`),
  "tests/e2e/people-souvenirs.spec.ts": spec(`import { kind } from "../../src/domain/souvenir";`),
  "tests/e2e/music-practice-sync.spec.ts": spec(),
  "tests/e2e/music-catalog-search-race.spec.ts": spec(),
  "tests/e2e/sync.spec.ts": spec(`import { signIn } from "./list-helpers";`),
  "tests/e2e/sync-status.spec.ts": spec(),
  "tests/e2e/app-update.spec.ts": spec(),
  "tests/e2e/movies-quotes.spec.ts": spec(),
  "tests/e2e/movies-stats.spec.ts": spec(),
  "tests/e2e/list-helpers.ts": `export const signIn = 1;`,
  "tests/e2e/code-projects-helpers.ts": `import { signIn } from "./list-helpers";\nexport const open = 1;`,
  "tests/e2e/today-helpers.ts": `export const seed = await import("./list-helpers");`,
};

const MAP: AffectedMap = {
  sets: { smoke: ["auth", "navigation", "today"] },
  ignore: ["docs/**", "specs/**", "**/*.md", "tests/unit/**", "scripts/**"],
  aliases: { souvenir: ["memories-*", "*-souvenirs"] },
  overrides: [
    {
      why: "service worker",
      files: ["src/app/sw*.ts", "next.config.ts"],
      specs: ["app-update", "navigation"],
    },
    { why: "sync engine", files: ["src/application/sync/**"], specs: ["sync*"] },
    { why: "server repositories", files: ["db/**", "src/adapters/postgres/**"], specs: ["sync"] },
    {
      why: "shared UI",
      exclusive: true,
      files: ["src/components/ui/**", "src/i18n/fr.json"],
      specs: ["@smoke"],
    },
  ],
};

const select = (changed: string[]) =>
  selectAffectedSpecs({ changed, e2eSources: SOURCES, map: MAP });
const names = (changed: string[]) =>
  select(changed).selected.map((s) => s.spec.replace("tests/e2e/", "").replace(".spec.ts", ""));
const SPEC_NAMES = Object.keys(SOURCES)
  .filter((f) => f.endsWith(".spec.ts"))
  .map((f) => f.replace("tests/e2e/", "").replace(".spec.ts", ""));

describe("globToRegExp", () => {
  it("keeps * inside a segment, lets ** cross them and expands {a,b}", () => {
    expect(globToRegExp("src/app/sw*.ts").test("src/app/sw-runtime-caching.ts")).toBe(true);
    expect(globToRegExp("src/*.ts").test("src/app/sw.ts")).toBe(false);
    expect(globToRegExp("src/**/auth/**").test("src/application/auth/session.ts")).toBe(true);
    expect(globToRegExp("**/*.md").test("README.md")).toBe(true);
    expect(globToRegExp("src/composition/{a,b}.ts").test("src/composition/b.ts")).toBe(true);
    expect(globToRegExp("src/app/(auth)/**").test("src/app/(auth)/sign-in/page.tsx")).toBe(true);
  });
});

describe("expandSpecPatterns", () => {
  it("matches names and globs, and expands @sets", () => {
    expect([...expandSpecPatterns(["sync*", "@smoke"], SPEC_NAMES, MAP.sets)].sort()).toEqual([
      "auth",
      "navigation",
      "sync",
      "sync-status",
      "today",
    ]);
  });
});

describe("area mapping", () => {
  it("reads path segments as kebab words without layer or wiring words", () => {
    expect(segmentWords("SessionGate.tsx")).toEqual(["session", "gate"]);
    expect(segmentWords("(auth)")).toEqual(["auth"]);
    expect(segmentWords("[id]")).toEqual([]);
    expect(segmentWords("0031_project_ideas.ts")).toEqual(["project", "ideas"]);
    expect(segmentWords("client-code-projects.ts")).toEqual(["code", "projects"]);
    expect(segmentWords("use-project-idea-actions.ts")).toEqual(["project", "idea", "actions"]);
  });

  it("takes the longest run of words that names specs, singular or plural", () => {
    const area = (file: string) =>
      areasOf(file, SPEC_NAMES, MAP.aliases).flatMap((a) => [...a.specs].sort());
    expect(area("src/adapters/indexeddb/movie-quote-repository.ts")).toEqual(["movies-quotes"]);
    expect(area("src/application/music-practice/log.ts")).toEqual(["music-practice-sync"]);
    expect(area("src/components/code-projects/project-page.tsx")).toEqual([
      "code-projects-a11y",
      "code-projects-today",
    ]);
    expect(area("src/app/(app)/souvenirs/page.tsx")).toEqual([
      "memories-souvenirs",
      "people-souvenirs",
    ]);
    expect(area("src/components/format-date.ts")).toEqual([]);
  });

  it("never maps a layer word (app, client, page…) to a spec", () => {
    expect(areasOf("src/app/(app)/page.tsx", ["app-update"], {})).toEqual([]);
    expect(
      areasOf("src/components/AppUpdateBanner.tsx", ["app-update"], {}).map((a) => a.key),
    ).toEqual(["app-update"]);
  });
});

describe("imports", () => {
  it("resolves relative and @/ imports, dynamic ones included, without extension", () => {
    expect(
      importTargets(
        "tests/e2e/x.spec.ts",
        `import a from "./list-helpers";\nimport fr from "../../src/i18n/fr.json";\nconst b = await import("@/domain/item");\nimport { test } from "@playwright/test";`,
      ),
    ).toEqual(["tests/e2e/list-helpers", "src/i18n/fr", "src/domain/item"]);
  });

  it("follows helpers that import helpers and remembers the first one", () => {
    const closure = importClosure(SOURCES).get("code-projects-today");
    expect(closure?.get("tests/e2e/code-projects-helpers")).toBeNull();
    expect(closure?.get("tests/e2e/list-helpers")).toBe("code-projects-helpers.ts");
  });
});

describe("selectAffectedSpecs", () => {
  it("runs nothing for docs, specs and unit tests, and says so", () => {
    const result = select(["docs/dev-tooling.md", "specs/024-x/tasks.md", "tests/unit/a.test.ts"]);
    expect(result.selected).toEqual([]);
    expect(result.nothing).toBe("only docs, specs, unit tests or tooling changed");
    expect(formatSelection(result, "affected: 0")).toContain("nothing to run: only docs");
    expect(select([]).nothing).toBe("no change since the base");
  });

  it("runs a changed spec, and every spec that reaches a changed helper", () => {
    expect(names(["tests/e2e/movies-stats.spec.ts"])).toEqual(["movies-stats"]);
    expect(names(["tests/e2e/list-helpers.ts"])).toEqual([
      "code-projects-a11y",
      "code-projects-today",
      "sync",
      "today",
    ]);
    const today = select(["tests/e2e/list-helpers.ts"]).selected.find((s) =>
      s.spec.endsWith("/today.spec.ts"),
    );
    expect(today?.reasons).toEqual(["imports tests/e2e/list-helpers.ts (via today-helpers.ts)"]);
  });

  it("runs specs that import a changed app file directly", () => {
    expect(names(["src/domain/souvenir.ts"])).toEqual(["memories-souvenirs", "people-souvenirs"]);
    const people = select(["src/domain/souvenir.ts"]).selected.find((s) =>
      s.spec.includes("people-souvenirs"),
    );
    expect(people?.reasons[0]).toBe("imports src/domain/souvenir.ts");
  });

  it("maps app code to its area's specs", () => {
    expect(names(["src/components/code-projects/project-page.tsx"])).toEqual([
      "code-projects-a11y",
      "code-projects-today",
    ]);
  });

  it("applies the override map for cross-cutting code, on top of the area", () => {
    expect(names(["src/app/sw.ts"])).toEqual(["app-update", "navigation"]);
    expect(names(["src/application/sync/engine.ts"])).toEqual(["sync", "sync-status"]);
    expect(names(["src/adapters/postgres/music-practice-log-repository.ts"])).toEqual([
      "music-practice-sync",
      "sync",
    ]);
    expect(names(["db/migrations/0031_movie_quotes.ts"])).toEqual(["movies-quotes", "sync"]);
  });

  it("keeps shared UI and strings to the smoke set, even where specs import them", () => {
    expect(names(["src/i18n/fr.json"])).toEqual(["auth", "navigation", "today"]);
    expect(names(["src/components/ui/Button.tsx"])).toEqual(["auth", "navigation", "today"]);
  });

  it("never runs zero specs for app code that maps to nothing: the smoke set runs", () => {
    const result = select(["src/components/format-date.ts"]);
    expect(names(["src/components/format-date.ts"])).toEqual(["auth", "navigation", "today"]);
    expect(result.selected[0].reasons).toEqual([
      "no area matched, smoke set: src/components/format-date.ts",
    ]);
  });

  it("lists the strongest reason first", () => {
    const result = select(["src/components/format-date.ts", "tests/e2e/today.spec.ts"]);
    const today = result.selected.find((s) => s.spec.endsWith("/today.spec.ts"));
    expect(today?.reasons[0]).toBe("changed spec");
    expect(formatSelection(result, "h")).toMatch(/today\.spec\.ts +← changed spec \(\+1 more\)/);
  });

  it("ignores a test support file no spec imports", () => {
    const result = select(["tests/helpers/setup.ts"]);
    expect(result.selected).toEqual([]);
    expect(result.nothing).toBe("only test support files that no spec imports changed");
  });
});

describe("the repository's affected-map.json", () => {
  const root = process.cwd();
  const e2eSources = Object.fromEntries(
    readdirSync(join(root, "tests/e2e"))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => [`tests/e2e/${name}`, readFileSync(join(root, "tests/e2e", name), "utf8")]),
  );
  const map = JSON.parse(
    readFileSync(join(root, "tests/e2e/affected-map.json"), "utf8"),
  ) as AffectedMap;
  const run = (changed: string[]) =>
    selectAffectedSpecs({ changed, e2eSources, map }).selected.map((s) =>
      s.spec.replace("tests/e2e/", "").replace(".spec.ts", ""),
    );
  const smoke = ["auth", "navigation", "today", "ui-foundations"];

  it("names only specs that exist", () => {
    const specNames = Object.keys(e2eSources)
      .filter((f) => f.endsWith(".spec.ts"))
      .map((f) => f.replace("tests/e2e/", "").replace(".spec.ts", ""));
    for (const pattern of [
      ...Object.values(map.sets ?? {}).flat(),
      ...(map.overrides ?? []).flatMap((r) => r.specs),
    ]) {
      expect(expandSpecPatterns([pattern], specNames, map.sets).size, pattern).toBeGreaterThan(0);
    }
  });

  it("runs the update and launch specs for the service worker and build id", () => {
    for (const file of ["src/app/sw.ts", "next.config.ts", "src/composition/build-id.ts"]) {
      expect(run([file])).toEqual(
        expect.arrayContaining([
          "app-update",
          "launch-pages-from-device",
          "offline-details",
          "pages-perf",
          "navigation",
        ]),
      );
    }
  });

  it("keeps fr.json, the UI kit, client.ts and dependencies to the smoke set", () => {
    for (const file of [
      "src/i18n/fr.json",
      "src/components/ui/Sheet.tsx",
      "src/composition/client.ts",
      "yarn.lock",
    ]) {
      expect(run([file]).sort()).toEqual(smoke);
    }
  });

  it("runs sync specs for the sync engine and auth/launch specs for the session gate", () => {
    expect(run(["src/application/sync/engine.ts"])).toEqual(
      expect.arrayContaining(["sync", "sync-parallel", "sync-status"]),
    );
    expect(run(["src/components/SessionGate.tsx"])).toEqual(
      expect.arrayContaining(["auth", "launch-local-first"]),
    );
  });

  it("maps feature folders to their specs", () => {
    expect(run(["src/components/code-projects/project-page.tsx"])).toEqual(
      expect.arrayContaining(["code-projects-today", "project-ideas"]),
    );
    expect(run(["src/application/fitness/log-set.ts"])).toEqual(
      expect.arrayContaining(["fitness-logging"]),
    );
    expect(run(["src/adapters/postgres/plants-garden-plant-repository.ts"]).sort()).toEqual([
      "plants-garden",
      "sync",
    ]);
    expect(run(["db/migrations/0031_project_ideas.ts"])).toEqual(
      expect.arrayContaining(["project-ideas", "sync"]),
    );
  });

  it("maps shopping quantity files to the lists and quick add specs (025)", () => {
    for (const file of [
      "src/domain/shopping/quantity.ts",
      "src/components/shopping/quantity-control.tsx",
    ]) {
      expect(run([file])).toEqual(expect.arrayContaining(["lists", "lists-calm", "quick-add"]));
    }
  });

  it("runs nothing for a docs-only change", () => {
    expect(
      run(["docs/dev-tooling.md", "specs/024-idees-de-projet/tasks.md", "scripts/dev/e2e.sh"]),
    ).toEqual([]);
  });
});

describe("capSelection", () => {
  const specs = [
    { spec: "area-long", reasons: ["area"], rank: 3 },
    { spec: "area-short", reasons: ["area"], rank: 3 },
    { spec: "changed", reasons: ["changed spec"], rank: 0 },
    { spec: "imports", reasons: ["import"], rank: 1 },
  ];
  const names = (list: { spec: string }[]) => list.map((entry) => entry.spec);

  it("keeps the strongest reasons, then the shortest specs, in the printed order", () => {
    const { kept, left } = capSelection(specs, 3, { "area-long": 40, "area-short": 2 });
    expect(names(kept)).toEqual(["area-short", "changed", "imports"]);
    expect(names(left)).toEqual(["area-long"]);
  });

  it("never leaves a changed spec out, and keeps everything under the limit", () => {
    const changed = ["a", "b", "c"].map((name) => ({ spec: name, reasons: [""], rank: 0 }));
    expect(names(capSelection([...changed, ...specs], 2).kept)).toEqual(["a", "b", "c", "changed"]);
    expect(capSelection(specs, 4).left).toEqual([]);
  });
});
