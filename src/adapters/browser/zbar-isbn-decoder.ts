import type { ZBarScanner } from "@undecaf/zbar-wasm";

import { pickIsbnBarcode } from "@/domain/isbn";

/** RGBA pixels, as `CanvasRenderingContext2D.getImageData` returns them. */
export type ScanImage = { width: number; height: number; data: Uint8ClampedArray };

/**
 * - "band": the centred strip under the on-screen guide, where the barcode lies across;
 * - "full": the whole frame, downscaled, for a barcode outside the band or turned.
 */
export type DecodeMode = "band" | "full";

export type IsbnImageDecoder = {
  decode(image: ScanImage, mode: DecodeMode): Promise<string | null>;
};

type Zbar = typeof import("@undecaf/zbar-wasm");

/**
 * zbar restricted to EAN-13, the only symbology an ISBN barcode uses (EAN-8 and UPC can never
 * be a book; the EAN-5 price add-on next to it is noise). ISBN-10/13 "symbologies" stay off:
 * zbar would rewrite the digits. The band scanner sweeps rows only, half the work: a barcode
 * across the band has vertical bars.
 */
function createScanner(zbar: Zbar, mode: DecodeMode): Promise<ZBarScanner> {
  return zbar.ZBarScanner.create().then((scanner) => {
    const { ZBarSymbolType: symbol, ZBarConfigType: config } = zbar;
    scanner.setConfig(symbol.ZBAR_NONE, config.ZBAR_CFG_ENABLE, 0);
    scanner.setConfig(symbol.ZBAR_EAN13, config.ZBAR_CFG_ENABLE, 1);
    if (mode === "band") scanner.setConfig(symbol.ZBAR_NONE, config.ZBAR_CFG_X_DENSITY, 0);
    return scanner;
  });
}

function exactBuffer(data: Uint8ClampedArray): ArrayBuffer {
  const { buffer, byteOffset, byteLength } = data;
  if (buffer instanceof ArrayBuffer && byteOffset === 0 && byteLength === buffer.byteLength) {
    return buffer;
  }
  return data.slice().buffer;
}

export function createZbarIsbnDecoder(
  load: () => Promise<Zbar> = () => import("@undecaf/zbar-wasm"),
): IsbnImageDecoder {
  const scanners = new Map<DecodeMode, Promise<ZBarScanner>>();

  return {
    async decode(image, mode) {
      const zbar = await load();
      let scanner = scanners.get(mode);
      if (scanner === undefined) {
        scanner = createScanner(zbar, mode);
        scanners.set(mode, scanner);
      }
      const symbols = await zbar.scanRGBABuffer(
        exactBuffer(image.data),
        image.width,
        image.height,
        await scanner,
      );
      return pickIsbnBarcode(symbols.map((symbol) => symbol.decode()));
    },
  };
}
