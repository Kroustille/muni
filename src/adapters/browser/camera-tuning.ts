import { BARCODE_SCAN_GUIDE } from "@/application/ports/barcode-scanner";

/*
 * Camera set-up for scanning a book's EAN-13, tuned for iOS Safari 17–26 (iPhones have no
 * BarcodeDetector, so zbar reads our pixels) and kept harmless elsewhere: every capability is
 * feature-detected and every constraint is an `ideal`, so no device is ever overconstrained.
 *
 * - Resolution. With no width/height Safari serves 640×480. A 37 mm EAN-13 held 20 cm away
 *   then gets under one pixel per bar module and zbar cannot read it, while the iPhone main
 *   camera cannot focus much closer (about 20 cm on Pro models). 1920×1080 matches an
 *   AVFoundation preset exactly (WebKit compares presets in sensor orientation and rotates
 *   frames afterwards, so a portrait phone delivers 1080×1920) and triples the pixels per
 *   module. 4K would cost power for little: 2× zoom on a 1080p stream already crops the
 *   12 MP sensor instead of upscaling.
 * - Which camera. `facingMode: environment` already gets the best one: WebKit ranks back
 *   cameras Triple > Dual Wide > Ultra Wide > Dual > Wide > Telephoto
 *   (`AVVideoCaptureSource::cameraCaptureDeviceTypes`), so iPhones with several lenses get
 *   the virtual camera, which switches to the ultra-wide (macro-capable) lens on its own when
 *   the book is too close for the main lens (WebKit bugs 253186, 262416). Choosing a device
 *   from enumerateDevices() would mean matching labels, which iOS localizes and only exposes
 *   after permission, to end up with the same device.
 * - Zoom. Safari exposes `zoom` since 17.4 (WebKit bug 253646). On the virtual cameras it is
 *   rescaled so that 1 = the main lens and 0.5 = the ultra-wide (range 0.5–10). Starting at 2×
 *   lets people hold the book at 20–30 cm, where the main lens focuses, while the barcode
 *   gets twice the pixels. Chrome on Android exposes zoom on most phones too.
 * - Focus. WebKit exposes no focusMode or pointsOfInterest (only a read-only `focusDistance`
 *   range, logged below), so focus stays the camera's own on iPhone. Chrome on Android lists
 *   focus modes: we keep "continuous" there.
 * - Torch. Offered when the track says it has one (WebKit: `hasTorch`; Chrome Android).
 */

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** The subset of `MediaTrackCapabilities` (Image Capture spec) the scanner looks at. */
export type CameraCapabilities = {
  zoom?: { min?: number; max?: number; step?: number };
  torch?: boolean;
  focusMode?: readonly string[];
  focusDistance?: { min?: number; max?: number };
};

export type CameraTuningPlan = {
  /** Zoom to start at, or null to leave zoom alone. */
  initialZoom: number | null;
  /** Presets for the zoom toggle; empty when fewer than two fit the camera's range. */
  zoomLevels: number[];
  continuousFocus: boolean;
  torch: boolean;
};

/** What we ask the camera for on top of the base constraints. */
export type CameraTweaks = {
  continuousFocus: boolean;
  zoom: number | null;
  torch: boolean | null;
};

export const BARCODE_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: "environment" },
  width: { ideal: 1920 },
  height: { ideal: 1080 },
  frameRate: { ideal: 30 },
};

/** Retried when a camera rejects the full request (some Android drivers, iOS 17 bug 264610). */
export const FALLBACK_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: "environment" },
};

const PREFERRED_ZOOM = 2;
const ZOOM_PRESETS = [1, 2, 3];
const EPSILON = 1e-6;

function finite(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function snapToStep(value: number, min: number, step: number | undefined): number {
  if (!finite(step) || step <= 0) return value;
  const snapped = min + Math.floor((value - min) / step + EPSILON) * step;
  return Math.round(snapped * 1000) / 1000;
}

export function planCameraTuning(capabilities: CameraCapabilities): CameraTuningPlan {
  const { zoom } = capabilities;
  let initialZoom: number | null = null;
  let zoomLevels: number[] = [];
  if (zoom && finite(zoom.min) && finite(zoom.max) && zoom.max > zoom.min) {
    const { min, max } = zoom;
    const clamped = Math.min(max, Math.max(min, PREFERRED_ZOOM));
    initialZoom = snapToStep(clamped, min, zoom.step);
    const levels = ZOOM_PRESETS.filter((level) => level >= min - EPSILON && level <= max + EPSILON);
    zoomLevels = levels.length >= 2 && levels.includes(initialZoom) ? levels : [];
  }
  return {
    initialZoom,
    zoomLevels,
    continuousFocus: capabilities.focusMode?.includes("continuous") ?? false,
    torch: capabilities.torch === true,
  };
}

/**
 * Constraints for `applyConstraints`. It replaces the track's whole constraint set, so the
 * base (resolution, facing mode) is repeated; each tweak gets its own advanced set, so one
 * the camera refuses does not drop the others.
 */
export function tuningConstraints(
  base: MediaTrackConstraints,
  tweaks: CameraTweaks,
): MediaTrackConstraints {
  const advanced: Record<string, unknown>[] = [];
  if (tweaks.continuousFocus) advanced.push({ focusMode: "continuous" });
  if (tweaks.zoom !== null) advanced.push({ zoom: tweaks.zoom });
  if (tweaks.torch !== null) advanced.push({ torch: tweaks.torch });
  return { ...base, advanced: advanced as MediaTrackConstraintSet[] };
}

/** The part of the video an `object-fit: cover` preview of size `box` actually shows. */
export function visibleVideoRect(video: Size, box: Size | null): Rect {
  if (box === null || box.width <= 0 || box.height <= 0) {
    return { x: 0, y: 0, width: video.width, height: video.height };
  }
  const scale = Math.max(box.width / video.width, box.height / video.height);
  const width = Math.min(video.width, Math.round(box.width / scale));
  const height = Math.min(video.height, Math.round(box.height / scale));
  return {
    x: Math.round((video.width - width) / 2),
    y: Math.round((video.height - height) / 2),
    width,
    height,
  };
}

/** How much more than the on-screen guide is decoded: people aim roughly. */
const BAND_SLACK = { width: 1.3, height: 1.6 };

/**
 * The centred band of the video under the on-screen guide (plus slack), in video pixels:
 * decoded at full resolution, it gives zbar every pixel the camera has on the barcode while
 * scanning a fraction of the frame.
 */
export function scanBandRect(video: Size, box: Size | null): Rect {
  const visible = visibleVideoRect(video, box);
  const width = Math.max(
    1,
    Math.min(
      visible.width,
      Math.round(visible.width * BARCODE_SCAN_GUIDE.width * BAND_SLACK.width),
    ),
  );
  const height = Math.max(
    1,
    Math.min(
      visible.height,
      Math.round(visible.height * BARCODE_SCAN_GUIDE.height * BAND_SLACK.height),
    ),
  );
  return {
    x: Math.min(
      video.width - width,
      Math.max(0, Math.round(visible.x + (visible.width - width) / 2)),
    ),
    y: Math.min(
      video.height - height,
      Math.max(0, Math.round(visible.y + (visible.height - height) / 2)),
    ),
    width,
    height,
  };
}

/** Longest side of the occasional whole-frame pass (a barcode outside the band, or turned). */
const FULL_FRAME_MAX_SIDE = 1280;

export function fullFrameDraw(video: Size): { source: Rect; output: Size } {
  const scale = Math.min(1, FULL_FRAME_MAX_SIDE / Math.max(video.width, video.height));
  return {
    source: { x: 0, y: 0, width: video.width, height: video.height },
    output: {
      width: Math.max(1, Math.round(video.width * scale)),
      height: Math.max(1, Math.round(video.height * scale)),
    },
  };
}
