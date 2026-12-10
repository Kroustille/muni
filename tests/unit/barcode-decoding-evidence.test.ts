import { getDefaultScanner, scanImageData } from "@undecaf/zbar-wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { fullFrameDraw, scanBandRect } from "@/adapters/browser/camera-tuning";
import { createZbarIsbnDecoder } from "@/adapters/browser/zbar-isbn-decoder";
import { pickIsbnBarcode } from "@/domain/isbn";

import {
  addNoise,
  blur,
  crop,
  downscale,
  renderBookScene,
  toRgba,
  transpose,
  type GrayImage,
} from "../helpers/barcode-scene";

/*
 * Decoder evidence for the iPhone bug (« le scan ISBN ne marche pas bien »), with the real
 * zbar WebAssembly build. A "sensor" frame is rendered at high resolution (portrait,
 * 2880×3840), then turned into what each pipeline actually gets:
 *
 * - old: Safari's default 640×480 stream (the whole sensor / 6), whole frame, every symbology;
 * - new: the 1920×1080 stream (a 16:9 crop of the sensor / 2, i.e. 1080×1920 in portrait),
 *   decoding only the centred band under the on-screen guide, EAN-13 only.
 *
 * At 5.4 sensor px per bar module, a 37 mm EAN-13 spans about 20 % of the frame width: a book
 * held ~20 cm from the main camera, the closest an iPhone Pro main lens focuses. The old
 * stream gets 0.9 px per module (zbar needs about 1.5); the new one 2.7.
 */

const ISBN = "9782246831761";
/** The preview box of the scan sheet on a 390 px wide phone (3:4). */
const PREVIEW = { width: 358, height: 477 };

function oldPipelineFrame(sensor: GrayImage): GrayImage {
  return addNoise(downscale(sensor, 6), 4);
}

function newPipelineFrame(sensor: GrayImage): GrayImage {
  const sixteenByNine = crop(sensor, { x: 360, y: 0, width: 2160, height: 3840 });
  return addNoise(downscale(sixteenByNine, 2), 4);
}

/** 2× zoom on the 1080p stream: the camera crops the sensor's centre instead of scaling it. */
function newPipelineZoomedFrame(sensor: GrayImage): GrayImage {
  return addNoise(crop(sensor, { x: 900, y: 960, width: 1080, height: 1920 }), 4);
}

async function oldDecode(frame: GrayImage): Promise<string | null> {
  const symbols = await scanImageData(toRgba(frame) as ImageData, await getDefaultScanner());
  return pickIsbnBarcode(symbols.map((symbol) => symbol.decode()));
}

const decoder = createZbarIsbnDecoder();

async function newDecode(frame: GrayImage): Promise<string | null> {
  const band = crop(frame, scanBandRect(frame, PREVIEW));
  return decoder.decode(toRgba(band), "band");
}

/*
 * Each 2880×3840 scene is rendered pixel by pixel in plain JS: about 2 s alone on a laptop, but
 * well over the 10 s hook default on a CI runner under coverage with other files in parallel.
 * These are evidence tests, not speed tests, so they get room.
 */
const SCENE_TIMEOUT_MS = 60_000;

describe(
  "ISBN decoding: old 480p pipeline vs 1080p centre band",
  { timeout: SCENE_TIMEOUT_MS },
  () => {
    let sharp20cm: GrayImage;
    let blurred20cm: GrayImage;
    let sharp30cm: GrayImage;

    beforeAll(() => {
      sharp20cm = renderBookScene({ width: 2880, height: 3840, isbn: ISBN, modulePx: 5.4 });
      blurred20cm = blur(sharp20cm, 2);
      sharp30cm = renderBookScene({ width: 2880, height: 3840, isbn: ISBN, modulePx: 3.6 });
    }, SCENE_TIMEOUT_MS);

    it("old: a book at 20 cm is unreadable in the whole 640×480 frame", async () => {
      expect(await oldDecode(oldPipelineFrame(sharp20cm))).toBeNull();
    });

    it("new: the same book reads in the 1080p centre band", async () => {
      expect(await newDecode(newPipelineFrame(sharp20cm))).toBe(ISBN);
    });

    it("slightly out of focus: old misses it, new still reads it", async () => {
      expect(await oldDecode(oldPipelineFrame(blurred20cm))).toBeNull();
      expect(await newDecode(newPipelineFrame(blurred20cm))).toBe(ISBN);
    });

    it("at 30 cm only the 2× zoom gives enough pixels", async () => {
      expect(await oldDecode(oldPipelineFrame(sharp30cm))).toBeNull();
      expect(await newDecode(newPipelineZoomedFrame(sharp30cm))).toBe(ISBN);
    });

    it("the old pipeline does read a barcode that is big in the frame (the generator is fair)", async () => {
      const close = renderBookScene({ width: 2880, height: 3840, isbn: ISBN, modulePx: 10.8 });
      expect(await oldDecode(oldPipelineFrame(close))).toBe(ISBN);
    });
  },
);

describe("zbar ISBN decoder", { timeout: SCENE_TIMEOUT_MS }, () => {
  it("reads a barcode turned a quarter in the whole-frame pass", async () => {
    const frame = newPipelineFrame(
      renderBookScene({ width: 2880, height: 3840, isbn: ISBN, modulePx: 9 }),
    );
    const sideways = transpose(frame);
    const { source, output } = fullFrameDraw(sideways);
    const factor = source.width / output.width;
    const scaled = factor >= 1.4 ? downscale(sideways, Math.round(factor)) : sideways;
    expect(await decoder.decode(toRgba(scaled), "full")).toBe(ISBN);
    // The band pass only sweeps rows, so it leaves turned barcodes to the full pass.
    expect(await decoder.decode(toRgba(sideways), "band")).toBeNull();
  });

  it("ignores EAN-13 barcodes that are not books", async () => {
    const grocery = newPipelineFrame(
      renderBookScene({ width: 2880, height: 3840, isbn: "3017620422003", modulePx: 7.2 }),
    );
    expect(await decoder.decode(toRgba(grocery), "full")).toBeNull();
  });

  it("returns null for a frame without any barcode", async () => {
    const empty = toRgba({ width: 64, height: 32, data: new Uint8ClampedArray(64 * 32).fill(200) });
    expect(await decoder.decode(empty, "band")).toBeNull();
  });
});
