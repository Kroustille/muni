import { describe, expect, it, vi } from "vitest";

import type { BarcodeScanFrame } from "@/adapters/browser/barcode-scanner";
import {
  createCameraBarcodeFrameSource,
  type CameraBarcodeFrameSourceDeps,
} from "@/adapters/browser/camera-barcode-frame-source";
import {
  BARCODE_VIDEO_CONSTRAINTS,
  FALLBACK_VIDEO_CONSTRAINTS,
  scanBandRect,
  tuningConstraints,
  type CameraCapabilities,
} from "@/adapters/browser/camera-tuning";
import type { DecodeMode, ScanImage } from "@/adapters/browser/zbar-isbn-decoder";
import type { BarcodeCameraState } from "@/application/ports/barcode-scanner";

type FakeTrackOptions = {
  /** null: the browser has no getCapabilities (older Firefox). */
  capabilities?: CameraCapabilities | null;
  rejectApply?: boolean;
};

function fakeTrack(options: FakeTrackOptions = {}) {
  const applied: MediaTrackConstraints[] = [];
  const track = {
    kind: "video",
    label: "Back Triple Camera",
    stopped: false,
    applied,
    stop: vi.fn(() => {
      track.stopped = true;
    }),
    getSettings: () => ({ width: 1080, height: 1920, frameRate: 30 }),
    getCapabilities: options.capabilities === null ? undefined : () => options.capabilities ?? {},
    applyConstraints: vi.fn(async (constraints: MediaTrackConstraints) => {
      if (options.rejectApply) throw new Error("refused");
      applied.push(constraints);
    }),
  };
  return track;
}

type FakeTrack = ReturnType<typeof fakeTrack>;

function fakeStream(track: FakeTrack): MediaStream {
  return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
}

function fakeVideo(size = { width: 1080, height: 1920 }, box = { width: 360, height: 480 }) {
  return {
    videoWidth: size.width,
    videoHeight: size.height,
    clientWidth: box.width,
    clientHeight: box.height,
    muted: false,
    srcObject: null as MediaStream | null,
    setAttribute: vi.fn(),
    play: vi.fn(async () => {}),
  };
}

function fakeCanvas() {
  const context = {
    drawImage: vi.fn(),
    getImageData: vi.fn((_x: number, _y: number, width: number, height: number): ScanImage => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    })),
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  return { canvas, context };
}

function namedError(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

function setUp(
  overrides: Omit<Partial<CameraBarcodeFrameSourceDeps>, "video"> & {
    track?: FakeTrack;
    video?: ReturnType<typeof fakeVideo>;
  } = {},
) {
  const { video: videoOverride, track: trackOverride, ...rest } = overrides;
  const track = trackOverride ?? fakeTrack();
  const video = videoOverride ?? fakeVideo();
  const { canvas, context } = fakeCanvas();
  const states: BarcodeCameraState[] = [];
  const decode = vi.fn(async (_image: ScanImage, _mode: DecodeMode) => null as string | null);
  const getUserMedia = vi.fn(async (_constraints: MediaStreamConstraints) => fakeStream(track));
  const deps: CameraBarcodeFrameSourceDeps = {
    video: video as unknown as HTMLVideoElement,
    getUserMedia,
    createCanvas: () => canvas,
    decoder: { decode },
    nextFrame: async () => {},
    wait: vi.fn(async () => {}),
    now: () => 0,
    log: () => {},
    onCameraState: (state) => states.push(state),
    ...rest,
  };
  const source = createCameraBarcodeFrameSource(deps);
  return { source, track, video, canvas, context, states, decode, getUserMedia, deps };
}

async function firstFrame(
  source: ReturnType<typeof createCameraBarcodeFrameSource>,
): Promise<{ frame: BarcodeScanFrame; iterator: AsyncIterator<BarcodeScanFrame> }> {
  const iterator = source.frames()[Symbol.asyncIterator]();
  const result = await iterator.next();
  if (result.done) throw new Error("no frame");
  return { frame: result.value, iterator };
}

describe("camera barcode frame source: opening the camera", () => {
  it("asks for the 1080p back camera without audio", async () => {
    const { source, getUserMedia, video, track } = setUp();
    await firstFrame(source);
    expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({
      video: BARCODE_VIDEO_CONSTRAINTS,
      audio: false,
    });
    expect(video.muted).toBe(true);
    expect(video.setAttribute).toHaveBeenCalledWith("playsinline", "true");
    expect(video.srcObject?.getVideoTracks()[0]).toBe(track);
    expect(video.play).toHaveBeenCalled();
  });

  it("retries with the plain back camera when the camera rejects the request", async () => {
    const track = fakeTrack();
    const getUserMedia = vi
      .fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>()
      .mockRejectedValueOnce(namedError("OverconstrainedError"))
      .mockResolvedValueOnce(fakeStream(track));
    const { source } = setUp({ track, getUserMedia });
    await firstFrame(source);
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      video: FALLBACK_VIDEO_CONSTRAINTS,
      audio: false,
    });
  });

  it("does not ask again when the camera is denied", async () => {
    const getUserMedia = vi.fn(async () => {
      throw namedError("NotAllowedError");
    });
    const { source } = setUp({ getUserMedia });
    await expect(firstFrame(source)).rejects.toThrow("NotAllowedError");
    expect(getUserMedia).toHaveBeenCalledOnce();
  });
});

describe("camera barcode frame source: zoom, focus and torch", () => {
  const iphoneLike: CameraCapabilities = { zoom: { min: 0.5, max: 10, step: 0.01 }, torch: true };

  it("starts at 2× (continuous focus where offered) and reports the controls", async () => {
    const track = fakeTrack({ capabilities: { ...iphoneLike, focusMode: ["continuous"] } });
    const { source, states } = setUp({ track });
    await firstFrame(source);
    expect(track.applied).toEqual([
      tuningConstraints(BARCODE_VIDEO_CONSTRAINTS, {
        continuousFocus: true,
        zoom: 2,
        torch: false,
      }),
    ]);
    expect(states.at(-1)).toEqual({ zoomLevels: [1, 2, 3], zoom: 2, torch: false });
  });

  it("leaves a camera without capabilities alone and offers no controls", async () => {
    const track = fakeTrack({ capabilities: null });
    const { source, states } = setUp({ track });
    await firstFrame(source);
    expect(track.applyConstraints).not.toHaveBeenCalled();
    expect(states.at(-1)).toEqual({ zoomLevels: [], zoom: null, torch: null });
  });

  it("keeps scanning without zoom when the camera refuses the tuning", async () => {
    const track = fakeTrack({ capabilities: iphoneLike, rejectApply: true });
    const { source, states } = setUp({ track });
    const { frame } = await firstFrame(source);
    expect(frame).toBeDefined();
    expect(states.at(-1)).toEqual({ zoomLevels: [], zoom: null, torch: false });
  });

  it("switches zoom and torch on request, keeping the other settings", async () => {
    const track = fakeTrack({ capabilities: iphoneLike });
    const { source, states } = setUp({ track });
    await firstFrame(source);

    await source.setZoom(3);
    expect(track.applied.at(-1)).toEqual(
      tuningConstraints(BARCODE_VIDEO_CONSTRAINTS, {
        continuousFocus: false,
        zoom: 3,
        torch: false,
      }),
    );
    expect(states.at(-1)).toEqual({ zoomLevels: [1, 2, 3], zoom: 3, torch: false });

    await source.setTorch(true);
    expect(track.applied.at(-1)).toEqual(
      tuningConstraints(BARCODE_VIDEO_CONSTRAINTS, {
        continuousFocus: false,
        zoom: 3,
        torch: true,
      }),
    );
    expect(states.at(-1)).toEqual({ zoomLevels: [1, 2, 3], zoom: 3, torch: true });
  });

  it("puts the zoom back when the camera refuses a new level", async () => {
    const track = fakeTrack({ capabilities: iphoneLike });
    const { source, states } = setUp({ track });
    await firstFrame(source);
    track.applyConstraints.mockRejectedValueOnce(new Error("refused"));
    await source.setZoom(1);
    expect(states.at(-1)).toEqual({ zoomLevels: [1, 2, 3], zoom: 2, torch: false });
  });

  it("ignores zoom and torch requests the camera cannot honour", async () => {
    const track = fakeTrack({ capabilities: {} });
    const { source } = setUp({ track });
    await firstFrame(source);
    await source.setZoom(2);
    await source.setTorch(true);
    expect(track.applyConstraints).not.toHaveBeenCalled();
  });
});

describe("camera barcode frame source: stopping", () => {
  it("stops the tracks, clears the video and ends the frames", async () => {
    const { source, track, video } = setUp();
    const { iterator } = await firstFrame(source);
    source.stopTracks();
    expect(track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
    expect(await iterator.next()).toEqual({ done: true, value: undefined });
  });

  it("stops a camera that arrives after the scan was closed (no camera light left on)", async () => {
    const track = fakeTrack();
    let resolve: (stream: MediaStream) => void = () => {};
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((done) => {
          resolve = done;
        }),
    );
    const { source, video } = setUp({ track, getUserMedia });
    const pending = source.frames()[Symbol.asyncIterator]().next();
    await Promise.resolve();
    source.stopTracks();
    resolve(fakeStream(track));
    expect(await pending).toEqual({ done: true, value: undefined });
    expect(track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  });

  it("releases the camera when the preview cannot start", async () => {
    const video = fakeVideo();
    video.play.mockRejectedValueOnce(namedError("NotSupportedError"));
    const { source, track } = setUp({ video });
    await expect(firstFrame(source)).rejects.toThrow("NotSupportedError");
    expect(track.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  });

  it("does not retry a failed camera once closed", async () => {
    let reject: (error: Error) => void = () => {};
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((_resolve, fail) => {
          reject = fail;
        }),
    );
    const { source } = setUp({ getUserMedia });
    const pending = source.frames()[Symbol.asyncIterator]().next();
    await Promise.resolve();
    source.stopTracks();
    reject(namedError("OverconstrainedError"));
    expect(await pending).toEqual({ done: true, value: undefined });
    expect(getUserMedia).toHaveBeenCalledOnce();
  });
});

describe("camera barcode frame source: decoding", () => {
  it("decodes the centred band at full resolution, and the whole frame every fourth pass", async () => {
    const { source, video, context, decode } = setUp();
    const iterator = source.frames()[Symbol.asyncIterator]();
    for (let pass = 0; pass < 4; pass++) {
      const { value } = await iterator.next();
      await (value as BarcodeScanFrame).scanWithWasm();
    }
    const band = scanBandRect({ width: 1080, height: 1920 }, { width: 360, height: 480 });
    expect(context.drawImage.mock.calls[0]).toEqual([
      video,
      band.x,
      band.y,
      band.width,
      band.height,
      0,
      0,
      band.width,
      band.height,
    ]);
    expect(decode.mock.calls.map(([, mode]) => mode)).toEqual(["band", "band", "band", "full"]);
    expect(decode.mock.calls[0]![0]).toMatchObject({ width: band.width, height: band.height });
    expect(context.drawImage.mock.calls[3]).toEqual([video, 0, 0, 1080, 1920, 0, 0, 720, 1280]);
  });

  it("returns the ISBN the decoder finds", async () => {
    const { source, decode } = setUp();
    decode.mockResolvedValueOnce("9782246831761");
    const { frame } = await firstFrame(source);
    expect(await frame.scanWithWasm()).toBe("9782246831761");
  });

  it("never runs two decodes at once", async () => {
    let finish: (value: string | null) => void = () => {};
    const decode = vi.fn(
      () =>
        new Promise<string | null>((done) => {
          finish = done;
        }),
    );
    const { source } = setUp({ decoder: { decode } });
    const { frame } = await firstFrame(source);
    const first = frame.scanWithWasm();
    const second = frame.scanWithWasm();
    expect(await second).toBeNull();
    expect(decode).toHaveBeenCalledOnce();
    finish("9782246831761");
    expect(await first).toBe("9782246831761");
  });

  it("only draws the next frame once the previous decode is over", async () => {
    let finish: (value: string | null) => void = () => {};
    const decode = vi.fn(
      () =>
        new Promise<string | null>((done) => {
          finish = done;
        }),
    );
    const nextFrame = vi.fn(async () => {});
    const { source } = setUp({ decoder: { decode }, nextFrame });
    const iterator = source.frames()[Symbol.asyncIterator]();
    const { value } = await iterator.next();
    const decoding = (value as BarcodeScanFrame).scanWithWasm();
    expect(nextFrame).toHaveBeenCalledTimes(1);
    finish(null);
    await decoding;
    await iterator.next();
    expect(nextFrame).toHaveBeenCalledTimes(2);
  });

  it("rests between decodes as long as the last one took (capped), keeping the UI smooth", async () => {
    let clock = 0;
    const decode = vi.fn(async () => {
      clock += 40;
      return null;
    });
    const wait = vi.fn(async (_ms: number) => {});
    const { source } = setUp({ decoder: { decode }, wait, now: () => clock });
    const iterator = source.frames()[Symbol.asyncIterator]();
    const { value } = await iterator.next();
    await (value as BarcodeScanFrame).scanWithWasm();
    await iterator.next();
    expect(wait).toHaveBeenCalledWith(40);

    decode.mockImplementationOnce(async () => {
      clock += 900;
      return null;
    });
    const next = await iterator.next();
    await (next.value as BarcodeScanFrame).scanWithWasm();
    await iterator.next();
    expect(wait).toHaveBeenLastCalledWith(250);
  });

  it("waits until the video has a size before producing frames", async () => {
    const video = fakeVideo({ width: 0, height: 0 });
    const nextFrame = vi.fn(async () => {
      if (nextFrame.mock.calls.length === 3) {
        video.videoWidth = 1080;
        video.videoHeight = 1920;
      }
    });
    const { source } = setUp({ video, nextFrame });
    await firstFrame(source);
    expect(nextFrame).toHaveBeenCalledTimes(3);
  });

  it("detects with the native detector on the whole frame", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ close })),
    );
    try {
      const { source } = setUp();
      const { frame } = await firstFrame(source);
      const detect = vi.fn(async () => [
        { rawValue: "4006381333931" },
        { rawValue: "9782246831761" },
      ]);
      expect(await frame.detectWithNative?.({ detect })).toBe("9782246831761");
      expect(close).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
