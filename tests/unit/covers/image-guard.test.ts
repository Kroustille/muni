import { describe, expect, it, vi } from "vitest";

import { createGuardedFetch, createSemaphore } from "@/adapters/cover-http/guarded-fetch";
import { CoverUpstreamError, toCoverImage } from "@/application/ports/cover-fetchers";
import {
  isAcceptedCoverImage,
  isAllowedCoverHost,
  isOpenLibraryCoverHost,
  isWikimediaCoverHost,
  MAX_COVER_IMAGE_BYTES,
  sniffCoverImageType,
} from "@/domain/cover-image";

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50,
]);
const GIF = new TextEncoder().encode("GIF89a....");
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
const RIFF_WAVE = Uint8Array.from([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45,
]);

describe("magic bytes", () => {
  it("recognises JPEG, PNG and WebP whatever the upstream Content-Type says", () => {
    expect(sniffCoverImageType(JPEG)).toBe("image/jpeg");
    expect(sniffCoverImageType(PNG)).toBe("image/png");
    expect(sniffCoverImageType(WEBP)).toBe("image/webp");
  });

  it("refuses SVG, GIF, other RIFF files, HTML and empty bodies", () => {
    for (const bytes of [
      GIF,
      SVG,
      RIFF_WAVE,
      new TextEncoder().encode("<html>"),
      new Uint8Array(),
    ]) {
      expect(sniffCoverImageType(bytes)).toBeNull();
      expect(isAcceptedCoverImage(bytes)).toBe(false);
    }
  });

  it("caps images at 2 MB", () => {
    const atCap = new Uint8Array(MAX_COVER_IMAGE_BYTES);
    atCap.set(JPEG);
    const overCap = new Uint8Array(MAX_COVER_IMAGE_BYTES + 1);
    overCap.set(JPEG);
    expect(isAcceptedCoverImage(atCap)).toBe(true);
    expect(isAcceptedCoverImage(overCap)).toBe(false);
    expect(toCoverImage(atCap).contentType).toBe("image/jpeg");
    expect(() => toCoverImage(overCap)).toThrow(CoverUpstreamError);
    expect(() => toCoverImage(SVG)).toThrow(CoverUpstreamError);
  });
});

describe("host allowlist", () => {
  it("allows the Open Library and Wikimedia hosts of the contract", () => {
    for (const host of [
      "covers.openlibrary.org",
      "openlibrary.org",
      "archive.org",
      "ia800100.us.archive.org",
    ]) {
      expect(isOpenLibraryCoverHost(host)).toBe(true);
      expect(isAllowedCoverHost(host)).toBe(true);
    }
    for (const host of [
      "www.wikidata.org",
      "commons.wikimedia.org",
      "upload.wikimedia.org",
      "thumb.wikimedia.org",
    ]) {
      expect(isWikimediaCoverHost(host)).toBe(true);
      expect(isAllowedCoverHost(host)).toBe(true);
    }
    expect(isAllowedCoverHost("COVERS.OPENLIBRARY.ORG.")).toBe(true);
  });

  it("refuses look-alikes and every other host", () => {
    for (const host of [
      "evil.test",
      "openlibrary.org.evil.test",
      "notarchive.org",
      "wikidata.org",
      "en.wikipedia.org",
      "localhost",
      "127.0.0.1",
    ]) {
      expect(isAllowedCoverHost(host)).toBe(false);
    }
    expect(isOpenLibraryCoverHost("upload.wikimedia.org")).toBe(false);
    expect(isWikimediaCoverHost("covers.openlibrary.org")).toBe(false);
  });
});

function redirect(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

function streamOf(chunks: number, chunkSize: number): ReadableStream<Uint8Array> {
  let sent = 0;
  return new ReadableStream({
    pull(controller) {
      if (sent >= chunks) {
        controller.close();
        return;
      }
      sent += 1;
      controller.enqueue(new Uint8Array(chunkSize));
    },
  });
}

describe("guarded fetch", () => {
  it("follows allowed redirects and returns the buffered body", async () => {
    const fetchFn = vi.fn(async (url: string) =>
      url.startsWith("https://commons.wikimedia.org/wiki/")
        ? redirect("/w/index.php?title=Special:Redirect/file/A.jpg&width=180")
        : url.startsWith("https://commons.wikimedia.org/w/")
          ? redirect("https://thumb.wikimedia.org/a/250px-A.jpg", 301)
          : new Response(JPEG, { headers: { "content-type": "image/jpeg" } }),
    );
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    const response = await guarded(
      "https://commons.wikimedia.org/wiki/Special:FilePath/A.jpg?width=180",
    );
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(fetchFn.mock.calls[1]?.[0]).toBe(
      "https://commons.wikimedia.org/w/index.php?title=Special:Redirect/file/A.jpg&width=180",
    );
  });

  it("aborts a redirect to a host outside the allowlist", async () => {
    const fetchFn = vi.fn(async () => redirect("https://evil.test/steal"));
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    await expect(guarded("https://covers.openlibrary.org/b/id/1-M.jpg")).rejects.toThrow(
      /not allowed: evil.test/,
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("applies the provider's own allowlist", async () => {
    const fetchFn = vi.fn(async () => redirect("https://upload.wikimedia.org/x.jpg"));
    const guarded = createGuardedFetch({
      fetch: fetchFn as unknown as typeof fetch,
      isAllowedHost: isOpenLibraryCoverHost,
    });
    await expect(guarded("https://covers.openlibrary.org/b/id/1-M.jpg")).rejects.toBeInstanceOf(
      CoverUpstreamError,
    );
  });

  it("refuses plain HTTP and disallowed first URLs without any request", async () => {
    const fetchFn = vi.fn();
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    await expect(guarded("http://covers.openlibrary.org/b/id/1-M.jpg")).rejects.toBeInstanceOf(
      CoverUpstreamError,
    );
    await expect(guarded("https://example.com/a.jpg")).rejects.toBeInstanceOf(CoverUpstreamError);
    await expect(guarded("not a url")).rejects.toBeInstanceOf(CoverUpstreamError);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("follows at most 3 redirects", async () => {
    let hop = 0;
    const fetchFn = vi.fn(async () => redirect(`https://openlibrary.org/hop/${(hop += 1)}`));
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    await expect(guarded("https://openlibrary.org/start")).rejects.toThrow(/redirects/);
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it("aborts the stream beyond the body cap", async () => {
    const fetchFn = vi.fn(async () => new Response(streamOf(10, 1024)));
    const guarded = createGuardedFetch({
      fetch: fetchFn as unknown as typeof fetch,
      maxBytes: 4096,
    });
    await expect(guarded("https://covers.openlibrary.org/b/id/1-M.jpg")).rejects.toThrow(
      /over 4096 bytes/,
    );
  });

  it("refuses a declared oversize body before reading it", async () => {
    const fetchFn = vi.fn(
      async () => new Response(streamOf(1, 10), { headers: { "content-length": "999999999" } }),
    );
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    await expect(guarded("https://covers.openlibrary.org/b/id/1-M.jpg")).rejects.toThrow(
      /too large/,
    );
  });

  it("turns network errors and timeouts into CoverUpstreamError", async () => {
    const fetchFn = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );
    const guarded = createGuardedFetch({
      fetch: fetchFn as unknown as typeof fetch,
      timeoutMs: 10,
    });
    await expect(guarded("https://openlibrary.org/works/OL1W.json")).rejects.toBeInstanceOf(
      CoverUpstreamError,
    );
  });

  it("sends the caller's headers but no cookies, referrer or automatic redirects", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 404 }));
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    const response = await guarded("https://openlibrary.org/isbn/1.json", {
      headers: { "User-Agent": "Muni/0.1" },
    });
    expect(response.status).toBe(404);
    expect(fetchFn).toHaveBeenCalledWith(
      "https://openlibrary.org/isbn/1.json",
      expect.objectContaining({
        headers: { "User-Agent": "Muni/0.1" },
        redirect: "manual",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("runs at most 4 upstream requests at once", async () => {
    let active = 0;
    let peak = 0;
    const fetchFn = vi.fn(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return new Response(JPEG);
    });
    const guarded = createGuardedFetch({ fetch: fetchFn as unknown as typeof fetch });
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        guarded(`https://covers.openlibrary.org/b/id/${i}-M.jpg`),
      ),
    );
    expect(fetchFn).toHaveBeenCalledTimes(10);
    expect(peak).toBe(4);
  });
});

describe("createSemaphore", () => {
  it("releases its slot when a task fails", async () => {
    const run = createSemaphore(1);
    await expect(run(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    await expect(run(async () => "next")).resolves.toBe("next");
  });
});
