import { describe, expect, it } from "vitest";

import {
  BARCODE_VIDEO_CONSTRAINTS,
  FALLBACK_VIDEO_CONSTRAINTS,
  fullFrameDraw,
  planCameraTuning,
  scanBandRect,
  tuningConstraints,
  visibleVideoRect,
} from "@/adapters/browser/camera-tuning";
import { BARCODE_SCAN_GUIDE } from "@/application/ports/barcode-scanner";

describe("barcode camera constraints", () => {
  it("asks for the back camera at 1080p, 30 fps, as ideals only (never overconstrained)", () => {
    expect(BARCODE_VIDEO_CONSTRAINTS).toEqual({
      facingMode: { ideal: "environment" },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
    });
    expect(FALLBACK_VIDEO_CONSTRAINTS).toEqual({ facingMode: { ideal: "environment" } });
  });
});

describe("planCameraTuning", () => {
  it("starts at 2× and offers 1×/2×/3× on a camera that zooms (iOS virtual camera range)", () => {
    expect(planCameraTuning({ zoom: { min: 0.5, max: 10, step: 0.01 } })).toEqual({
      initialZoom: 2,
      zoomLevels: [1, 2, 3],
      continuousFocus: false,
      torch: false,
    });
  });

  it("clamps the starting zoom to a short range and only offers levels inside it", () => {
    expect(planCameraTuning({ zoom: { min: 1, max: 2.5, step: 0.1 } })).toMatchObject({
      initialZoom: 2,
      zoomLevels: [1, 2],
    });
    expect(planCameraTuning({ zoom: { min: 1, max: 1.6, step: 0.1 } })).toMatchObject({
      initialZoom: 1.6,
      zoomLevels: [],
    });
  });

  it("snaps the starting zoom to the camera's step", () => {
    expect(planCameraTuning({ zoom: { min: 1, max: 1.75, step: 0.5 } }).initialZoom).toBe(1.5);
  });

  it("leaves zoom alone when the camera cannot zoom or reports a broken range", () => {
    const none = { initialZoom: null, zoomLevels: [] };
    expect(planCameraTuning({})).toMatchObject(none);
    expect(planCameraTuning({ zoom: { min: 1, max: 1 } })).toMatchObject(none);
    expect(planCameraTuning({ zoom: { min: Number.NaN, max: 4 } })).toMatchObject(none);
    expect(planCameraTuning({ zoom: { max: 4 } })).toMatchObject(none);
  });

  it("keeps continuous autofocus and offers the torch only when the camera supports them", () => {
    expect(
      planCameraTuning({ focusMode: ["manual", "single-shot", "continuous"], torch: true }),
    ).toMatchObject({ continuousFocus: true, torch: true });
    expect(planCameraTuning({ focusMode: ["manual"], torch: false })).toMatchObject({
      continuousFocus: false,
      torch: false,
    });
  });
});

describe("tuningConstraints", () => {
  it("keeps the base constraints and puts each tweak in its own advanced set", () => {
    expect(
      tuningConstraints(BARCODE_VIDEO_CONSTRAINTS, {
        continuousFocus: true,
        zoom: 2,
        torch: false,
      }),
    ).toEqual({
      ...BARCODE_VIDEO_CONSTRAINTS,
      advanced: [{ focusMode: "continuous" }, { zoom: 2 }, { torch: false }],
    });
  });

  it("omits what the camera does not support", () => {
    expect(
      tuningConstraints(FALLBACK_VIDEO_CONSTRAINTS, {
        continuousFocus: false,
        zoom: null,
        torch: null,
      }),
    ).toEqual({ ...FALLBACK_VIDEO_CONSTRAINTS, advanced: [] });
  });
});

describe("scan region geometry", () => {
  it("computes the part of the video an object-cover preview shows", () => {
    // Portrait 1080p in a 3:4 box: full width, a centred 1440 px tall slice.
    expect(visibleVideoRect({ width: 1080, height: 1920 }, { width: 360, height: 480 })).toEqual({
      x: 0,
      y: 240,
      width: 1080,
      height: 1440,
    });
    // Landscape 1080p (desktop or fake camera) in the same box: a centred 810 px wide slice.
    expect(visibleVideoRect({ width: 1920, height: 1080 }, { width: 360, height: 480 })).toEqual({
      x: 555,
      y: 0,
      width: 810,
      height: 1080,
    });
  });

  it("falls back to the whole frame when the preview has no size yet", () => {
    expect(visibleVideoRect({ width: 640, height: 480 }, null)).toEqual({
      x: 0,
      y: 0,
      width: 640,
      height: 480,
    });
    expect(visibleVideoRect({ width: 640, height: 480 }, { width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
      width: 640,
      height: 480,
    });
  });

  it("decodes a centred band around the on-screen guide, at full resolution", () => {
    const video = { width: 1080, height: 1920 };
    const box = { width: 360, height: 480 };
    const band = scanBandRect(video, box);
    const visible = visibleVideoRect(video, box);

    // Wider and taller than the guide (people aim roughly) but inside the visible area.
    expect(band.width).toBeGreaterThan(visible.width * BARCODE_SCAN_GUIDE.width);
    expect(band.height).toBeGreaterThan(visible.height * BARCODE_SCAN_GUIDE.height);
    expect(band.width).toBeLessThanOrEqual(visible.width);
    expect(band.height).toBeLessThan(visible.height / 2);
    // Centred on the preview's centre, in whole pixels.
    expect(Math.abs(band.x + band.width / 2 - 540)).toBeLessThanOrEqual(1);
    expect(Math.abs(band.y + band.height / 2 - 960)).toBeLessThanOrEqual(1);
    for (const value of Object.values(band)) expect(Number.isInteger(value)).toBe(true);
    // Far fewer pixels than the whole 1080p frame.
    expect(band.width * band.height).toBeLessThan((1080 * 1920) / 3);
  });

  it("keeps the band inside tiny or odd frames", () => {
    const band = scanBandRect({ width: 3, height: 2 }, null);
    expect(band.x).toBeGreaterThanOrEqual(0);
    expect(band.y).toBeGreaterThanOrEqual(0);
    expect(band.width).toBeGreaterThanOrEqual(1);
    expect(band.height).toBeGreaterThanOrEqual(1);
    expect(band.x + band.width).toBeLessThanOrEqual(3);
    expect(band.y + band.height).toBeLessThanOrEqual(2);
  });

  it("downscales the occasional full-frame pass so it stays cheap", () => {
    expect(fullFrameDraw({ width: 1080, height: 1920 })).toEqual({
      source: { x: 0, y: 0, width: 1080, height: 1920 },
      output: { width: 720, height: 1280 },
    });
    expect(fullFrameDraw({ width: 640, height: 480 })).toEqual({
      source: { x: 0, y: 0, width: 640, height: 480 },
      output: { width: 640, height: 480 },
    });
  });
});
