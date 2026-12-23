import { injectManifestOptions } from "@serwist/next/schema";
import { describe, expect, it } from "vitest";

import { SHELL_ID } from "@/composition/page-shells";
import { appShellPagesTransform, serviceWorkerOptions } from "@/composition/service-worker-options";

const build = {
  buildId: "build-b",
  staticRoutes: () => ["/", "/library", "/souvenirs"],
  dynamicRoutes: () => [] as string[],
};

/** The options as `@serwist/next` resolves them, its defaults filled in. */
const resolved = () => injectManifestOptions.parse(serviceWorkerOptions(build));

describe("service worker options", () => {
  it("never reloads open pages when the browser comes back online", () => {
    // Offline-first: sync resumes on « online » by itself; a reload would drop what is on screen.
    expect(resolved().reloadOnOnline).toBe(false);
  });

  it("still registers the worker built from src/app/sw.ts", () => {
    expect(resolved()).toMatchObject({
      register: true,
      disable: false,
      swSrc: "src/app/sw.ts",
      swDest: "public/sw.js",
    });
  });

  it("keeps Serwist's own list of public files (no additionalPrecacheEntries)", () => {
    expect(serviceWorkerOptions(build)).not.toHaveProperty("additionalPrecacheEntries");
    expect(resolved().manifestTransforms).toHaveLength(1);
  });
});

describe("the build's pages in the precache manifest (023 US3, D4)", () => {
  const chunk = { url: "/_next/static/chunks/app-abc.js", revision: null, size: 1200 };

  it("adds every static page with the build id as its revision", async () => {
    const result = await appShellPagesTransform(build)([chunk]);
    expect(result.manifest).toEqual([
      chunk,
      { url: "/", revision: "build-b", size: 0 },
      { url: "/library", revision: "build-b", size: 0 },
      { url: "/souvenirs", revision: "build-b", size: 0 },
    ]);
  });

  it("adds one shell per dynamic route, with the same revision (2026-12-23)", async () => {
    const dynamicRoutes = () => ["/items/[id]", "/fitness/exercises/[exerciseId]/progression"];
    const result = await appShellPagesTransform({ ...build, dynamicRoutes })([chunk]);
    expect(result.manifest.slice(4)).toEqual([
      { url: `/items/${SHELL_ID}`, revision: "build-b", size: 0 },
      { url: `/fitness/exercises/${SHELL_ID}/progression`, revision: "build-b", size: 0 },
    ]);
  });

  it("gives every page a new revision in a new build", async () => {
    const next = await appShellPagesTransform({ ...build, buildId: "build-c" })([]);
    expect(next.manifest.map((entry) => entry.revision)).toEqual(["build-c", "build-c", "build-c"]);
  });

  it("never lists a page twice", async () => {
    const result = await appShellPagesTransform(build)([
      { url: "/library", revision: "build-b", size: 0 },
    ]);
    expect(result.manifest.filter((entry) => entry.url === "/library")).toHaveLength(1);
  });

  it("fails the build rather than ship a worker that stores no page", () => {
    expect(() => appShellPagesTransform({ ...build, staticRoutes: () => [] })([chunk])).toThrow(
      /no static page/,
    );
  });

  it("reads the pages only when the worker is built", () => {
    let reads = 0;
    const options = serviceWorkerOptions({
      ...build,
      staticRoutes: () => {
        reads += 1;
        return ["/"];
      },
    });
    expect(reads).toBe(0);
    void options.manifestTransforms[0]([]);
    expect(reads).toBe(1);
  });
});
