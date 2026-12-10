import type {
  BarcodeCameraControls,
  BarcodeCameraState,
} from "@/application/ports/barcode-scanner";
import { pickIsbnBarcode } from "@/domain/isbn";

import type { BarcodeFrameSource, BarcodeScanFrame } from "./barcode-scanner";
import {
  BARCODE_VIDEO_CONSTRAINTS,
  FALLBACK_VIDEO_CONSTRAINTS,
  fullFrameDraw,
  planCameraTuning,
  scanBandRect,
  tuningConstraints,
  type CameraCapabilities,
  type CameraTuningPlan,
  type CameraTweaks,
  type Rect,
  type Size,
} from "./camera-tuning";
import {
  createZbarIsbnDecoder,
  type DecodeMode,
  type IsbnImageDecoder,
  type ScanImage,
} from "./zbar-isbn-decoder";

export type CameraBarcodeFrameSource = BarcodeFrameSource &
  BarcodeCameraControls & {
    /** Stops the camera (its light goes off) and ends `frames()`. Final. */
    stopTracks(): void;
  };

type ScanContext = {
  drawImage(
    image: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  getImageData(sx: number, sy: number, sw: number, sh: number): ScanImage;
};

type ScanCanvas = {
  width: number;
  height: number;
  getContext(type: "2d", options?: CanvasRenderingContext2DSettings): ScanContext | null;
};

export type CameraBarcodeFrameSourceDeps = {
  video?: HTMLVideoElement;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  /** Called once the camera runs, then on every zoom/torch change. */
  onCameraState?: (state: BarcodeCameraState) => void;
  decoder?: IsbnImageDecoder;
  createCanvas?: () => ScanCanvas;
  /** Resolves on the next display frame (requestAnimationFrame). */
  nextFrame?: () => Promise<void>;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Diagnostics (camera picked, resolution, zoom range, decode time); console.debug by default. */
  log?: (message: string, details: Record<string, unknown>) => void;
};

/** One decode in four looks at the whole frame (downscaled); the others at the centred band. */
const FULL_FRAME_EVERY = 4;
/** Rest between decodes = the last decode's duration, so zbar never takes over the main thread. */
const MAX_REST_MS = 250;
/** Decodes measured before logging their average. */
const TIMING_SAMPLE = 30;
/** Errors after which a plainer request may still get a camera. */
const RETRYABLE_ERRORS = new Set([
  "OverconstrainedError",
  "ConstraintNotSatisfiedError",
  "NotReadableError",
  "AbortError",
  "TypeError",
]);

type VideoTrack = MediaStreamTrack & { getCapabilities?: () => MediaTrackCapabilities };

function readCapabilities(track: VideoTrack): CameraCapabilities {
  try {
    return typeof track.getCapabilities === "function"
      ? (track.getCapabilities() as CameraCapabilities)
      : {};
  } catch {
    return {};
  }
}

function errorName(error: unknown): string {
  return error instanceof Error || (typeof error === "object" && error !== null && "name" in error)
    ? String((error as { name: unknown }).name)
    : "";
}

function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export function createCameraBarcodeFrameSource(
  deps: CameraBarcodeFrameSourceDeps = {},
): CameraBarcodeFrameSource {
  const video = deps.video ?? document.createElement("video");
  video.setAttribute("playsinline", "true");
  video.muted = true;

  const canvas: ScanCanvas = deps.createCanvas?.() ?? document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const decoder = deps.decoder ?? createZbarIsbnDecoder();
  const nextFrame =
    deps.nextFrame ??
    (() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  const wait =
    deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? (() => performance.now());
  const log = deps.log ?? ((message, details) => console.debug(message, details));

  let stopped = false;
  let stream: MediaStream | null = null;
  let track: VideoTrack | null = null;
  let base: MediaTrackConstraints = BARCODE_VIDEO_CONSTRAINTS;
  let plan: CameraTuningPlan = planCameraTuning({});
  let tweaks: CameraTweaks = { continuousFocus: false, zoom: null, torch: null };
  /** Serializes applyConstraints calls, so quick taps on zoom/torch apply in order. */
  let applying: Promise<void> = Promise.resolve();
  let decoding = false;
  const timings: Record<DecodeMode, number[]> = { band: [], full: [] };

  function emitState(): void {
    deps.onCameraState?.({
      zoomLevels: tweaks.zoom === null ? [] : plan.zoomLevels,
      zoom: tweaks.zoom,
      torch: tweaks.torch,
    });
  }

  async function openStream(): Promise<MediaStream | null> {
    const getUserMedia =
      deps.getUserMedia ??
      ((constraints: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(constraints));
    try {
      base = BARCODE_VIDEO_CONSTRAINTS;
      return await getUserMedia({ video: base, audio: false });
    } catch (error) {
      if (stopped) return null;
      if (!RETRYABLE_ERRORS.has(errorName(error))) throw error;
      base = FALLBACK_VIDEO_CONSTRAINTS;
      return getUserMedia({ video: base, audio: false });
    }
  }

  async function tune(videoTrack: VideoTrack): Promise<void> {
    const capabilities = readCapabilities(videoTrack);
    plan = planCameraTuning(capabilities);
    tweaks = {
      continuousFocus: plan.continuousFocus,
      zoom: plan.initialZoom,
      torch: plan.torch ? false : null,
    };
    if (plan.continuousFocus || plan.initialZoom !== null) {
      try {
        await videoTrack.applyConstraints(tuningConstraints(base, tweaks));
      } catch {
        tweaks = { continuousFocus: false, zoom: null, torch: tweaks.torch };
      }
    }
    if (stopped) return;
    emitState();
    const settings = videoTrack.getSettings?.() ?? {};
    log("[muni scan] camera", {
      label: videoTrack.label,
      width: settings.width,
      height: settings.height,
      frameRate: settings.frameRate,
      zoom: (settings as { zoom?: number }).zoom,
      zoomRange: capabilities.zoom,
      minFocusDistanceM: capabilities.focusDistance?.min,
      focusModes: capabilities.focusMode,
      torch: capabilities.torch,
      fallbackConstraints: base === FALLBACK_VIDEO_CONSTRAINTS,
    });
  }

  /** Opens and tunes the camera; false when the scan was closed meanwhile. */
  async function start(): Promise<boolean> {
    const opened = await openStream();
    if (opened === null) return false;
    if (stopped) {
      stopStream(opened);
      return false;
    }
    stream = opened;
    track = (opened.getVideoTracks()[0] as VideoTrack | undefined) ?? null;
    video.srcObject = opened;
    try {
      await video.play();
    } catch (error) {
      if (stopped) return false;
      stop();
      throw error;
    }
    if (track !== null && !stopped) await tune(track);
    return !stopped;
  }

  function stop(): void {
    stopped = true;
    if (stream !== null) stopStream(stream);
    stream = null;
    track = null;
    video.srcObject = null;
  }

  function changeTweaks(change: Partial<CameraTweaks>): Promise<void> {
    const run = async () => {
      if (stopped || track === null) return;
      const previous = tweaks;
      tweaks = { ...tweaks, ...change };
      emitState();
      try {
        await track.applyConstraints(tuningConstraints(base, tweaks));
      } catch {
        if (stopped) return;
        tweaks = previous;
        emitState();
      }
    };
    applying = applying.then(run, run);
    return applying;
  }

  function recordTiming(mode: DecodeMode, ms: number): void {
    const list = timings[mode];
    list.push(ms);
    if (list.length !== TIMING_SAMPLE) return;
    const average = list.reduce((sum, value) => sum + value, 0) / list.length;
    log("[muni scan] decode time", { mode, averageMs: Math.round(average) });
  }

  function bandDraw(size: Size): { source: Rect; output: Size } {
    const box =
      video.clientWidth > 0 && video.clientHeight > 0
        ? { width: video.clientWidth, height: video.clientHeight }
        : null;
    const source = scanBandRect(size, box);
    return { source, output: { width: source.width, height: source.height } };
  }

  async function decodeFrame(
    target: ScanContext,
    size: Size,
    mode: DecodeMode,
    timing: { ms: number },
  ): Promise<string | null> {
    if (decoding || stopped) return null;
    decoding = true;
    const started = now();
    try {
      const { source, output } = mode === "band" ? bandDraw(size) : fullFrameDraw(size);
      if (canvas.width !== output.width) canvas.width = output.width;
      if (canvas.height !== output.height) canvas.height = output.height;
      target.drawImage(
        video,
        source.x,
        source.y,
        source.width,
        source.height,
        0,
        0,
        output.width,
        output.height,
      );
      const image = target.getImageData(0, 0, output.width, output.height);
      return await decoder.decode(image, mode);
    } finally {
      timing.ms = now() - started;
      decoding = false;
      recordTiming(mode, timing.ms);
    }
  }

  async function detectNative(
    detector: Parameters<NonNullable<BarcodeScanFrame["detectWithNative"]>>[0],
  ): Promise<string | null> {
    const bitmap = await createImageBitmap(video);
    try {
      const results = await detector.detect(bitmap);
      return pickIsbnBarcode(results.map((entry) => entry.rawValue));
    } finally {
      bitmap.close();
    }
  }

  return {
    async *frames(): AsyncIterable<BarcodeScanFrame> {
      if (context === null) {
        throw new Error("Canvas 2D context unavailable");
      }
      if (!(await start())) return;

      let pass = 0;
      let rest = 0;
      while (!stopped) {
        if (rest > 0) await wait(rest);
        await nextFrame();
        if (stopped) return;
        const size = { width: video.videoWidth, height: video.videoHeight };
        if (size.width === 0 || size.height === 0) {
          rest = 0;
          continue;
        }
        const mode: DecodeMode = pass % FULL_FRAME_EVERY === FULL_FRAME_EVERY - 1 ? "full" : "band";
        pass += 1;
        // The consumer awaits each frame's decode before asking for the next one, so decodes
        // never overlap and frames that arrive meanwhile are skipped.
        const timing = { ms: 0 };
        yield {
          detectWithNative: detectNative,
          scanWithWasm: () => decodeFrame(context, size, mode, timing),
        };
        rest = Math.min(MAX_REST_MS, timing.ms);
      }
    },
    setZoom(level) {
      if (tweaks.zoom === null) return Promise.resolve();
      return changeTweaks({ zoom: level });
    },
    setTorch(on) {
      if (tweaks.torch === null) return Promise.resolve();
      return changeTweaks({ torch: on });
    },
    stopTracks: stop,
  };
}
