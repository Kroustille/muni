export interface BarcodeScanner {
  /** Continuously scan frames until `stop()`; invokes callback with a raw ISBN string. */
  scanContinuous(callback: (isbn: string) => void): Promise<void>;
  stop(): void;
}

/**
 * The on-screen target for the barcode, as fractions of the camera preview (centred). The
 * scan UI draws it and the camera decodes that area of the video (with some slack), so both
 * must read it from here.
 */
export const BARCODE_SCAN_GUIDE = { width: 0.7, height: 0.28 } as const;

/** What the running camera lets the user adjust, known once it has started. */
export type BarcodeCameraState = {
  /** Zoom presets to offer (e.g. [1, 2, 3]); empty when the camera cannot zoom. */
  zoomLevels: readonly number[];
  /** Current zoom, or null when the camera cannot zoom. */
  zoom: number | null;
  /** Torch on or off, or null when the camera has no torch. */
  torch: boolean | null;
};

export interface BarcodeCameraControls {
  setZoom(level: number): Promise<void>;
  setTorch(on: boolean): Promise<void>;
}
