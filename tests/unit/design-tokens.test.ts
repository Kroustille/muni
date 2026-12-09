import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  DOMAIN_COLOR_TOKEN,
  FEATURE_VISUAL,
  LIST_TYPE_VISUAL,
  domainColor,
} from "@/components/list-type-visual";

const CSS = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");

function block(selectorPattern: RegExp): string {
  const match = selectorPattern.exec(CSS);
  if (!match) throw new Error(`block not found: ${selectorPattern}`);
  const start = CSS.indexOf("{", match.index) + 1;
  let depth = 1;
  let i = start;
  while (depth > 0 && i < CSS.length) {
    if (CSS[i] === "{") depth += 1;
    if (CSS[i] === "}") depth -= 1;
    i += 1;
  }
  return CSS.slice(start, i - 1);
}

function declarations(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

const light = declarations(block(/:root,\s*:root\.light\s*\{/));
const dark = declarations(block(/:root\.dark\s*\{/));
const systemDark = declarations(block(/:root:not\(\.light\):not\(\.dark\)\s*\{/));
const theme = declarations(block(/@theme inline\s*\{/));

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const PALETTE = [
  "--encre",
  "--brume",
  "--carte",
  "--trait",
  "--sourdine",
  "--aube",
  "--aube-pale",
  "--plume",
  "--plume-pale",
  "--sur-aube",
  "--livre",
  "--film",
  "--musique",
  "--recette",
  "--courses",
  "--plante",
  "--sport",
  "--souvenir",
];

describe("Aube design tokens (016)", () => {
  it("uses the approved proposal values", () => {
    expect(light["--encre"]).toBe("#171a2f");
    expect(light["--brume"]).toBe("#f4f3f8");
    expect(light["--aube"]).toBe("#ff7a45");
    expect(light["--plume"]).toBe("#4c42d6");
    expect(dark["--brume"]).toBe("#11121e");
    expect(dark["--aube"]).toBe("#ff8e5e");
    expect(dark["--plume"]).toBe("#a69dff");
  });

  it("defines every palette colour in light, dark and system-dark", () => {
    for (const token of PALETTE) {
      expect(light[token], `light ${token}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark[token], `dark ${token}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(systemDark[token], `system dark ${token}`).toBe(dark[token]);
    }
  });

  it("keeps body text, secondary text, links and actions readable in both themes", () => {
    for (const [name, t] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      expect(contrast(t["--encre"]!, t["--brume"]!), `${name} encre/brume`).toBeGreaterThanOrEqual(
        7,
      );
      expect(
        contrast(t["--sourdine"]!, t["--carte"]!),
        `${name} sourdine/carte`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(t["--sourdine"]!, t["--brume"]!),
        `${name} sourdine/brume`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t["--plume"]!, t["--carte"]!), `${name} plume/carte`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrast(t["--plume"]!, t["--plume-pale"]!),
        `${name} plume/plume-pale`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(t["--sur-aube"]!, t["--aube"]!),
        `${name} sur-aube/aube`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(t["--alerte"]!, t["--carte"]!),
        `${name} alerte/carte`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(t["--succes"]!, t["--carte"]!),
        `${name} succes/carte`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("gives every domain colour at least 3:1 on the dark surfaces", () => {
    for (const token of new Set(Object.values(DOMAIN_COLOR_TOKEN))) {
      expect(
        contrast(dark[token]!, dark["--carte"]!),
        `${token} on dark carte`,
      ).toBeGreaterThanOrEqual(3);
      expect(
        contrast(dark[token]!, dark["--brume"]!),
        `${token} on dark brume`,
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("maps every list type and feature to a theme-aware domain colour", () => {
    for (const v of [...Object.values(LIST_TYPE_VISUAL), ...Object.values(FEATURE_VISUAL)]) {
      expect(v.accentColor).toBe(domainColor(v.domain));
      expect(v.accentColor).toMatch(/^var\(--[a-z]+\)$/);
      expect(v.accentSoft).toContain(v.accentColor);
    }
  });

  it("keeps the semantic names working on top of the palette", () => {
    for (const name of [
      "background",
      "foreground",
      "surface",
      "border",
      "muted",
      "accent",
      "accent-foreground",
      "danger",
      "primary",
      "primary-foreground",
      "destructive",
      "success",
      "ring",
    ]) {
      expect(theme[`--color-${name}`], name).toMatch(/^var\(--[a-z-]+\)$/);
    }
  });
});

const TAILWIND_PALETTE =
  /^(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}$/;
const TAILWIND_KEYWORDS = new Set(["transparent", "current", "white", "black", "inherit"]);
const COLOR_UTILITY =
  /(?<![\w-])(?:[a-z-]+:)*(bg|text|border|border-[trblxy]|ring|ring-offset|accent|outline|fill|stroke|from|to|via|divide|placeholder|caret|decoration)-([a-z][a-z0-9-]*?)(?:\/\d+)?(?![\w-])/g;
/** Non-colour utilities sharing the same prefixes. */
const NOT_COLOR =
  /^(xs|sm|base|lg|xl|\dxl|left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip|none|solid|dashed|dotted|double|hidden|inset|offset-\d|\d+|[trblxy](-\d+)?|x|y|md|cover|contain|fixed|local|scroll|repeat|no-repeat|origin-[a-z]+|clip-[a-z]+|blend-[a-z-]+|gradient-[a-z-]+|collapse|separate|auto|underline|overline|line-through|from-font|wavy|spacing|opacity-\d+)$/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("colour utilities used in src", () => {
  it("all resolve to a defined theme colour", () => {
    const defined = new Set(
      Object.keys(theme)
        .filter((k) => k.startsWith("--color-"))
        .map((k) => k.slice("--color-".length)),
    );
    const undefinedClasses = new Set<string>();
    for (const file of [
      ...sourceFiles(join(process.cwd(), "src/components")),
      ...sourceFiles(join(process.cwd(), "src/app")),
    ]) {
      const source = readFileSync(file, "utf8");
      for (const classAttr of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)) {
        const classes = classAttr[1] ?? classAttr[2] ?? "";
        for (const m of classes.matchAll(COLOR_UTILITY)) {
          const name = m[2]!;
          if (NOT_COLOR.test(name) || TAILWIND_PALETTE.test(name) || TAILWIND_KEYWORDS.has(name))
            continue;
          if (!defined.has(name)) undefinedClasses.add(`${m[0]} (${file.split("/src/")[1]})`);
        }
      }
    }
    expect([...undefinedClasses]).toEqual([]);
  });
});
