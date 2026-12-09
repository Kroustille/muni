#!/usr/bin/env node
// Generates a use case + its first (failing) unit test, following src/application conventions
// (e.g. books/lookup-book.ts): `XxxDeps` with injected ports, an `Xxx` function type with a
// typed result, and a `createXxx(deps)` factory.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node scripts/dev/scaffold.mjs use-case <area> <name>

Creates src/application/<area>/<name>.ts and tests/unit/<area>/<name>.test.ts; the test fails
until the use case is implemented (TDD). <area> and <name> are kebab-case (area may be nested:
books/series). Existing files are never overwritten.
Example: node scripts/dev/scaffold.mjs use-case books archive-book`;

const [kind, area, name] = process.argv.slice(2);
if (kind === "-h" || kind === "--help") {
  console.log(USAGE);
  process.exit(0);
}
const kebab = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
if (
  kind !== "use-case" ||
  !area ||
  !name ||
  !area.split("/").every((p) => kebab.test(p)) ||
  !kebab.test(name)
) {
  console.error(USAGE);
  process.exit(2);
}

const pascal = name.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const camel = pascal[0].toLowerCase() + pascal.slice(1);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const srcFile = join(root, "src/application", area, `${name}.ts`);
const testFile = join(root, "tests/unit", area, `${name}.test.ts`);
for (const file of [srcFile, testFile]) {
  if (existsSync(file)) {
    console.error(`scaffold: ${relative(root, file)} already exists; nothing written`);
    process.exit(1);
  }
}

const source = `export type ${pascal}Input = {
  // TODO: what the caller passes (ids, form values…)
};

export type ${pascal}Result =
  | { readonly status: "ok" }
  // TODO: one variant per expected outcome the UI must handle
  | { readonly status: "not_found" };

export type ${pascal}Deps = {
  // TODO: ports from src/application/ports (repositories, catalog lookups, id generator…)
  now: () => Date;
};

export type ${pascal} = (input: ${pascal}Input) => Promise<${pascal}Result>;

export function create${pascal}(deps: ${pascal}Deps): ${pascal} {
  return async (input) => {
    throw new Error(
      \`${camel} is not implemented yet (input \${JSON.stringify(input)}, ports \${Object.keys(deps).join(", ")})\`,
    );
  };
}
`;

const test = `import { describe, expect, it } from "vitest";

import { create${pascal}, type ${pascal}Deps } from "@/application/${area}/${name}";

const NOW = new Date("2026-01-01T12:00:00.000Z");

function setup(overrides: Partial<${pascal}Deps> = {}) {
  const deps: ${pascal}Deps = { now: () => NOW, ...overrides };
  return { ${camel}: create${pascal}(deps), deps };
}

describe("${camel} use case", () => {
  // TODO: rename after the first behaviour, then make it pass.
  it("succeeds for a valid input", async () => {
    const { ${camel} } = setup();
    await expect(${camel}({})).resolves.toEqual({ status: "ok" });
  });
});
`;

mkdirSync(dirname(srcFile), { recursive: true });
mkdirSync(dirname(testFile), { recursive: true });
writeFileSync(srcFile, source);
writeFileSync(testFile, test);
console.log(relative(root, srcFile));
console.log(
  `${relative(root, testFile)}  (fails until implemented: yarn vitest run ${relative(root, testFile)})`,
);
