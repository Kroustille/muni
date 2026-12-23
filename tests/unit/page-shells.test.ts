import { describe, expect, it } from "vitest";

import { fillShell, isShellUrl, SHELL_ID, shellFor, shellUrl } from "@/composition/page-shells";
import { exerciseCatalogDocumentSchema } from "@/domain/fitness/catalog";
import catalog from "../../public/fitness/exercises.catalog.json";

/** 023 FR-007 (2026-12-23): a page with a dynamic segment opens from its route's stored shell. */

const UUID = "3f2b1c9a-1111-4222-8333-abcdefabcdef";
const SHELLS = [
  "/items/[id]",
  "/plants/[id]",
  "/plants/potager/[id]",
  "/fitness/exercises/[exerciseId]/progression",
].map(shellUrl);

const HOSTILE = [
  "<script>alert(1)</script>",
  '"-alert(1)-"',
  "'",
  "\\",
  "\\u003c",
  "a%22b",
  "a%20b",
  "%3Cscript%3E",
  "%2e%2e",
  "..",
  "a.b",
  "$L1",
  "$&",
  "a$b",
  "a`b",
  "a\nb",
  "a\u2028b",
  "é",
  "",
  "-a",
  "_a",
  "__proto__",
  "a".repeat(65),
];

describe("shellUrl", () => {
  it("is the route's page for an id that is a valid UUID, the length of a real one", () => {
    expect(SHELL_ID).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(shellUrl("/items/[id]")).toBe(`/items/${SHELL_ID}`);
    expect(shellUrl("/fitness/exercises/[exerciseId]/progression")).toBe(
      `/fitness/exercises/${SHELL_ID}/progression`,
    );
  });

  it("tells a shell from the other entries of the precache", () => {
    for (const url of SHELLS) expect(isShellUrl(url), url).toBe(true);
    for (const url of ["/", "/items", `/x${SHELL_ID}`, "/_next/static/chunks/a.js"]) {
      expect(isShellUrl(url), url).toBe(false);
    }
  });
});

describe("shellFor", () => {
  it("gives the route's shell and the id of the address", () => {
    expect(shellFor(`/items/${UUID}`, SHELLS)).toEqual({ url: `/items/${SHELL_ID}`, id: UUID });
    expect(shellFor(`/plants/potager/${UUID}`, SHELLS)).toEqual({
      url: `/plants/potager/${SHELL_ID}`,
      id: UUID,
    });
    expect(shellFor("/fitness/exercises/developpe-couche-barre/progression", SHELLS)).toEqual({
      url: `/fitness/exercises/${SHELL_ID}/progression`,
      id: "developpe-couche-barre",
    });
  });

  it("knows every exercise of the catalogue", () => {
    for (const { id } of exerciseCatalogDocumentSchema.parse(catalog).exercises) {
      expect(shellFor(`/fitness/exercises/${id}/progression`, SHELLS)?.id).toBe(id);
    }
  });

  it("gives nothing for another address", () => {
    for (const path of [
      "/",
      "/items",
      `/items/${UUID}/`,
      `/items/${UUID}/x`,
      `/fitness/exercises/${UUID}`,
      `/envies/${UUID}`,
      `/auth/${UUID}`,
    ]) {
      expect(shellFor(path, SHELLS), path).toBeNull();
    }
  });

  it("gives nothing for an id that could be more than an id", () => {
    for (const id of HOSTILE) {
      expect(shellFor(`/items/${id}`, SHELLS), JSON.stringify(id)).toBeNull();
      // As the browser writes it in the address.
      const { pathname } = new URL(`/items/${encodeURIComponent(id)}`, "https://muni.example");
      expect(shellFor(pathname, SHELLS), pathname).toBeNull();
    }
  });

  it("gives nothing when two routes could answer: the server decides", () => {
    const shells = [shellUrl("/a/[id]/b"), shellUrl("/a/c/[id]")];
    expect(shellFor("/a/c/b", shells)).toBeNull();
    expect(shellFor("/a/c/d", shells)?.id).toBe("d");
  });
});

describe("fillShell", () => {
  const html = `<main></main><script>self.__next_f.push([1,"{\\"id\\":\\"${SHELL_ID}\\"}"])</script><!--${SHELL_ID}-->`;
  const stored = (body: string, init: ResponseInit = {}) =>
    new Response(body, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": "default-src 'self'",
        "content-encoding": "gzip",
        "content-length": "12",
        "x-muni-build": "build-b",
      },
      ...init,
    });

  it("puts the id everywhere the shell has its own, and keeps the page's headers", async () => {
    const page = (await fillShell(stored(html), UUID))!;
    const text = await page.text();
    expect(text).toBe(html.split(SHELL_ID).join(UUID));
    expect(text).not.toContain(SHELL_ID);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(page.headers.get("content-security-policy")).toBe("default-src 'self'");
    expect(page.headers.get("x-muni-build")).toBe("build-b");
    // They described the body the server sent.
    expect(page.headers.has("content-encoding")).toBe(false);
    expect(page.headers.has("content-length")).toBe(false);
  });

  it("refuses what is no shell, or an id that could be more than an id", async () => {
    expect(await fillShell(stored("<main></main>"), UUID)).toBeUndefined();
    expect(await fillShell(stored(html, { status: 404 }), UUID)).toBeUndefined();
    for (const id of HOSTILE) {
      expect(await fillShell(stored(html), id), JSON.stringify(id)).toBeUndefined();
    }
  });
});
