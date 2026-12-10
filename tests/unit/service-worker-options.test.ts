import { injectManifestOptions } from "@serwist/next/schema";
import { describe, expect, it } from "vitest";

import { serviceWorkerOptions } from "@/composition/service-worker-options";

/** The options as `@serwist/next` resolves them, its defaults filled in. */
const resolved = () => injectManifestOptions.parse(serviceWorkerOptions);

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
});
