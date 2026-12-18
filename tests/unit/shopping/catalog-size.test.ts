import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

/**
 * SC-008: the catalog rides in the app shell (plan D9), so what it brings must stay within 15 KB
 * gzip. The sources are gzipped unminified, an upper bound: minification only shrinks them.
 */
const SOURCES = [
  "src/domain/shopping/grocery-catalog.ts",
  "src/domain/shopping/product-lookup.ts",
  "src/domain/shopping/product-name.ts",
  "src/domain/shopping/quantity-text.ts",
  "src/domain/shopping/quantity.ts",
  "src/domain/units.ts",
];

const BUDGET_BYTES = 15 * 1024;

describe("catalog size (025 SC-008)", () => {
  it("keeps the catalog and its lookup within 15 KB gzip", () => {
    const source = SOURCES.map((path) => readFileSync(join(process.cwd(), path), "utf8")).join(
      "\n",
    );
    const gzipped = gzipSync(Buffer.from(source, "utf8"), { level: 9 }).byteLength;
    expect(gzipped).toBeLessThanOrEqual(BUDGET_BYTES);
  });
});
