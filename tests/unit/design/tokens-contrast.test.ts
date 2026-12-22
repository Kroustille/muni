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
  "--aube-vif",
  "--aube-texte",
  "--controle",
  "--erreur",
  "--erreur-pale",
  "--succes",
  "--sur-domaine",
  "--livre",
  "--film",
  "--musique",
  "--recette",
  "--courses",
  "--plante",
  "--sport",
  "--souvenir",
  "--code",
  "--carre-1",
  "--carre-2",
  "--carre-3",
  "--carre-4",
  "--carre-bord",
];

/** 027 FR-025: the four shades of a square, from few activities to many. */
const SQUARE_SHADES = ["--carre-1", "--carre-2", "--carre-3", "--carre-4"];

/** Foreground, background, minimum ratio: text needs 4.5, non-text UI and graphics need 3. */
const CONTRAST_PAIRS: readonly (readonly [string, string, number])[] = [
  ["--encre", "--brume", 4.5],
  ["--encre", "--carte", 4.5],
  ["--encre", "--aube-pale", 4.5],
  ["--sourdine", "--brume", 4.5],
  ["--sourdine", "--carte", 4.5],
  ["--sourdine", "--aube-pale", 4.5],
  ["--sur-aube", "--aube", 4.5],
  ["--aube-texte", "--carte", 4.5],
  ["--aube-texte", "--aube-pale", 4.5],
  ["--plume", "--carte", 4.5],
  ["--plume", "--brume", 4.5],
  ["--plume", "--plume-pale", 4.5],
  ["--carte", "--encre", 4.5],
  ["--erreur", "--carte", 4.5],
  ["--erreur", "--erreur-pale", 4.5],
  ["--aube-vif", "--carte", 3],
  ["--aube-vif", "--brume", 3],
  ["--aube-vif", "--aube-pale", 3],
  ["--controle", "--carte", 3],
  ["--controle", "--brume", 3],
  ["--succes", "--carte", 3],
  // 020 « ardoise »: the code domain colour, always next to its icon and label.
  ["--code", "--carte", 3],
  ["--code", "--brume", 3],
  // 027 FR-025: the outline separates an active square from the ground and from an empty one.
  ["--carre-bord", "--brume", 3],
  ["--carre-bord", "--carte", 3],
  ["--carre-bord", "--trait", 3],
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

  it("uses the design specification contrast companions", () => {
    expect(light["--aube-vif"]).toBe("#e25a24");
    expect(light["--aube-texte"]).toBe("#b5461a");
    expect(light["--controle"]).toBe("#8e8aa3");
    expect(light["--erreur"]).toBe("#b42318");
    expect(dark["--erreur"]).toBe("#ff8a80");
  });

  it("defines every palette colour in light, dark and system-dark", () => {
    for (const token of PALETTE) {
      expect(light[token], `light ${token}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark[token], `dark ${token}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(systemDark[token], `system dark ${token}`).toBe(dark[token]);
    }
  });

  it.each(["light", "dark"] as const)(
    "meets the design specification § 3.3 contrast pairs in %s",
    (name) => {
      const tokens = name === "light" ? light : dark;
      const failures = CONTRAST_PAIRS.filter(
        ([fg, bg, min]) => contrast(tokens[fg]!, tokens[bg]!) < min,
      ).map(([fg, bg, min]) => `${fg} on ${bg} < ${min}`);
      expect(failures).toEqual([]);
    },
  );

  it.each(["light", "dark"] as const)(
    "tells each shade of a square from the next in %s (027 FR-025)",
    (name) => {
      const tokens = name === "light" ? light : dark;
      const steps = SQUARE_SHADES.slice(1).map((shade, i) => ({
        pair: `${SQUARE_SHADES[i]} / ${shade}`,
        ratio: contrast(tokens[SQUARE_SHADES[i]!]!, tokens[shade]!),
      }));
      expect(steps.filter(({ ratio }) => ratio < 1.3)).toEqual([]);
    },
  );

  it("goes from pale to deep in light, and from dim to bright in dark (027 FR-025)", () => {
    const lightScale = SQUARE_SHADES.map((shade) => luminance(light[shade]!));
    const darkScale = SQUARE_SHADES.map((shade) => luminance(dark[shade]!));
    expect(lightScale).toEqual([...lightScale].sort((a, b) => b - a));
    expect(darkScale).toEqual([...darkScale].sort((a, b) => a - b));
  });

  it("exposes the squares' colours as utilities (027)", () => {
    for (const token of [...SQUARE_SHADES, "--carre-bord"]) {
      expect(theme[`--color-${token.slice(2)}`]).toBe(`var(${token})`);
    }
  });

  it("colours cover placeholder titles per domain and theme", () => {
    for (const [name, tokens] of [
      ["light", light],
      ["dark", dark],
    ] as const) {
      for (const domain of ["--livre", "--film", "--musique", "--sport"]) {
        expect(
          contrast(tokens["--sur-domaine"]!, tokens[domain]!),
          `${name} sur-domaine on ${domain}`,
        ).toBeGreaterThanOrEqual(3);
      }
      for (const domain of ["--recette", "--courses", "--plante", "--souvenir"]) {
        expect(
          contrast(tokens["--sur-aube"]!, tokens[domain]!),
          `${name} sur-aube on ${domain}`,
        ).toBeGreaterThanOrEqual(3);
      }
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

  it("no longer defines the legacy semantic names (016 T1626: Aube names only)", () => {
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
      expect(theme[`--color-${name}`], name).toBeUndefined();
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
