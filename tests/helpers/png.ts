import { inflateSync } from "node:zlib";

/** A decoded 8-bit PNG (greyscale, RGB, grey+alpha or RGBA; no palette, no interlacing). */
export type DecodedPng = { width: number; height: number; colorType: number; alpha: Uint8Array };

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Bytes per pixel and alpha byte offset (-1: no alpha channel) per PNG colour type. */
const LAYOUT: Record<number, { bpp: number; alphaAt: number }> = {
  0: { bpp: 1, alphaAt: -1 },
  2: { bpp: 3, alphaAt: -1 },
  4: { bpp: 2, alphaAt: 1 },
  6: { bpp: 4, alphaAt: 3 },
};

export function isPng(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(0, 8)).equals(SIGNATURE);
}

/** Width and height from the IHDR chunk, without decoding the pixels. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  if (!isPng(bytes)) throw new Error("not a PNG");
  const view = Buffer.from(bytes);
  return { width: view.readUInt32BE(16), height: view.readUInt32BE(20) };
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Decodes the pixels far enough to read every alpha value (255 everywhere when opaque). */
export function decodePng(bytes: Uint8Array): DecodedPng {
  const view = Buffer.from(bytes);
  const { width, height } = pngSize(bytes);
  const bitDepth = view[24];
  const colorType = view[25];
  const layout = LAYOUT[colorType];
  if (bitDepth !== 8 || !layout || view[28] !== 0) {
    throw new Error(`unsupported PNG (bit depth ${bitDepth}, colour type ${colorType})`);
  }
  const idat: Buffer[] = [];
  for (let at = 8; at < view.length; ) {
    const length = view.readUInt32BE(at);
    const type = view.toString("latin1", at + 4, at + 8);
    if (type === "IDAT") idat.push(view.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const { bpp, alphaAt } = layout;
  const stride = width * bpp;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x += 1) {
      const left = x >= bpp ? pixels[y * stride + x - bpp] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[(y - 1) * stride + x - bpp] : 0;
      const predictor = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter];
      if (predictor === undefined) throw new Error(`bad PNG filter ${filter}`);
      pixels[y * stride + x] = (line[x] + predictor) & 0xff;
    }
  }
  const alpha = new Uint8Array(width * height).fill(255);
  if (alphaAt >= 0) for (let i = 0; i < alpha.length; i += 1) alpha[i] = pixels[i * bpp + alphaAt];
  return { width, height, colorType, alpha };
}

export const isOpaque = (png: DecodedPng) => png.alpha.every((value) => value === 255);

/** The images of an ICO file: declared size and the embedded bytes (PNG or BMP). */
export function readIco(bytes: Uint8Array): { size: number; image: Uint8Array }[] {
  const view = Buffer.from(bytes);
  if (view.readUInt16LE(0) !== 0 || view.readUInt16LE(2) !== 1) throw new Error("not an ICO");
  return Array.from({ length: view.readUInt16LE(4) }, (_, index) => {
    const entry = 6 + index * 16;
    const length = view.readUInt32LE(entry + 8);
    const offset = view.readUInt32LE(entry + 12);
    return { size: view[entry] || 256, image: view.subarray(offset, offset + length) };
  });
}
