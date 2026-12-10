/**
 * Synthetic camera frames of a book's ISBN barcode, for decoder evidence (unit tests) and
 * Chromium's fake camera (e2e). A tiny EAN-13 encoder renders the bars with exact
 * anti-aliasing, so a frame can hold a barcode whose modules are a fraction of a pixel wide,
 * like a real book held at a distance in front of a 480p camera.
 */

export type GrayImage = { width: number; height: number; data: Uint8ClampedArray };

const L_CODES = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];
const R_CODES = L_CODES.map((code) => [...code].map((bit) => (bit === "1" ? "0" : "1")).join(""));
const G_CODES = R_CODES.map((code) => [...code].reverse().join(""));
/** Left-half parity per leading digit (L = odd, G = even). */
const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** EAN-13 bars as 95 modules (true = dark), guards included. */
export function ean13Modules(digits: string): boolean[] {
  if (!/^\d{13}$/.test(digits)) throw new Error(`EAN-13 needs 13 digits, got ${digits}`);
  const parity = PARITY[Number(digits[0])]!;
  let bits = "101";
  for (let i = 1; i <= 6; i++) {
    const digit = Number(digits[i]);
    bits += parity[i - 1] === "L" ? L_CODES[digit] : G_CODES[digit];
  }
  bits += "01010";
  for (let i = 7; i <= 12; i++) bits += R_CODES[Number(digits[i])];
  bits += "101";
  return [...bits].map((bit) => bit === "1");
}

/** Deterministic PRNG (mulberry32), so frames are identical on every run. */
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export type BookSceneOptions = {
  width: number;
  height: number;
  isbn: string;
  /** Width of one bar module in pixels (sub-pixel values are anti-aliased). */
  modulePx: number;
  /** Barcode centre, as fractions of the frame (default: centre). */
  center?: { x: number; y: number };
  seed?: number;
};

/**
 * A book's back cover: a textured coloured background with blocks of "text", and a white
 * label holding the EAN-13 (quiet zones included), its bars about 0.7 × its width tall.
 */
export function renderBookScene(options: BookSceneOptions): GrayImage {
  const { width, height, isbn, modulePx } = options;
  const random = prng(options.seed ?? 7);
  const data = new Uint8ClampedArray(width * height);

  // Background: a soft diagonal gradient (the cover) with a little texture.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shade = 96 + 48 * ((x / width + y / height) / 2);
      data[y * width + x] = shade + (random() - 0.5) * 18;
    }
  }

  // Blocks of "text": thin dark strokes in rows, like a blurb on the back cover.
  const lineHeight = Math.max(2, Math.round(modulePx * 6));
  for (let block = 0; block < 6; block++) {
    const blockX = Math.floor(random() * width * 0.7);
    const blockY = Math.floor(random() * height * 0.8);
    for (let line = 0; line < 5; line++) {
      const y0 = blockY + line * lineHeight * 2;
      let x = blockX;
      const end = Math.min(width, blockX + width * 0.25);
      while (x < end) {
        const word = Math.max(2, Math.round(random() * lineHeight * 4));
        for (let y = y0; y < Math.min(height, y0 + lineHeight); y++) {
          for (let dx = 0; dx < word && x + dx < width; dx++) data[y * width + x + dx] = 40;
        }
        x += word + lineHeight;
      }
    }
  }

  // White label with the barcode: 11 modules of quiet zone left, 7 right (EAN-13 spec).
  const modules = ean13Modules(isbn);
  const barsWidth = modules.length * modulePx;
  const barsHeight = Math.round(barsWidth * 0.7);
  const center = options.center ?? { x: 0.5, y: 0.5 };
  const barsLeft = center.x * width - barsWidth / 2;
  const barsTop = Math.round(center.y * height - barsHeight / 2);
  const labelLeft = Math.floor(barsLeft - 11 * modulePx);
  const labelRight = Math.ceil(barsLeft + barsWidth + 7 * modulePx);
  const labelTop = Math.floor(barsTop - 4 * modulePx);
  const labelBottom = Math.ceil(barsTop + barsHeight + 12 * modulePx);
  for (let y = Math.max(0, labelTop); y < Math.min(height, labelBottom); y++) {
    for (let x = Math.max(0, labelLeft); x < Math.min(width, labelRight); x++) {
      data[y * width + x] = 236;
    }
  }

  // Each column's darkness = exact share of the pixel covered by dark modules.
  for (let x = Math.max(0, Math.floor(barsLeft)); x < Math.min(width, barsLeft + barsWidth); x++) {
    let dark = 0;
    const first = Math.max(0, Math.floor((x - barsLeft) / modulePx));
    const last = Math.min(modules.length - 1, Math.floor((x + 1 - barsLeft) / modulePx));
    for (let index = first; index <= last; index++) {
      if (!modules[index]) continue;
      const start = barsLeft + index * modulePx;
      const overlap = Math.min(x + 1, start + modulePx) - Math.max(x, start);
      if (overlap > 0) dark += overlap;
    }
    const value = 236 - dark * (236 - 24);
    for (let y = Math.max(0, barsTop); y < Math.min(height, barsTop + barsHeight); y++) {
      data[y * width + x] = value;
    }
  }
  return { width, height, data };
}

/** Area-average downscale by an integer factor (what a lower-resolution sensor mode does). */
export function downscale(image: GrayImage, factor: number): GrayImage {
  const width = Math.floor(image.width / factor);
  const height = Math.floor(image.height / factor);
  const data = new Uint8ClampedArray(width * height);
  const area = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        const row = (y * factor + dy) * image.width + x * factor;
        for (let dx = 0; dx < factor; dx++) sum += image.data[row + dx]!;
      }
      data[y * width + x] = sum / area;
    }
  }
  return { width, height, data };
}

export type Rect = { x: number; y: number; width: number; height: number };

export function crop(image: GrayImage, rect: Rect): GrayImage {
  const data = new Uint8ClampedArray(rect.width * rect.height);
  for (let y = 0; y < rect.height; y++) {
    const from = (rect.y + y) * image.width + rect.x;
    data.set(image.data.subarray(from, from + rect.width), y * rect.width);
  }
  return { width: rect.width, height: rect.height, data };
}

/** The image turned a quarter (rows become columns): a book held sideways. */
export function transpose(image: GrayImage): GrayImage {
  const data = new Uint8ClampedArray(image.data.length);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      data[x * image.height + y] = image.data[y * image.width + x]!;
    }
  }
  return { width: image.height, height: image.width, data };
}

/** Separable box blur run three times (close to a Gaussian): a lens slightly out of focus. */
export function blur(image: GrayImage, radius: number): GrayImage {
  let current = image.data;
  const { width, height } = image;
  const pass = (source: Uint8ClampedArray, horizontal: boolean): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(source.length);
    const span = radius * 2 + 1;
    const lines = horizontal ? height : width;
    const length = horizontal ? width : height;
    for (let line = 0; line < lines; line++) {
      const at = (i: number) => {
        const clamped = Math.min(length - 1, Math.max(0, i));
        return horizontal ? line * width + clamped : clamped * width + line;
      };
      let sum = 0;
      for (let i = -radius; i <= radius; i++) sum += source[at(i)]!;
      for (let i = 0; i < length; i++) {
        out[at(i)] = sum / span;
        sum += source[at(i + radius + 1)]! - source[at(i - radius)]!;
      }
    }
    return out;
  };
  for (let round = 0; round < 3; round++) {
    current = pass(pass(current, true), false);
  }
  return { width, height, data: current };
}

/** Sensor noise: uniform ±amplitude, deterministic. */
export function addNoise(image: GrayImage, amplitude: number, seed = 11): GrayImage {
  const random = prng(seed);
  const data = new Uint8ClampedArray(image.data.length);
  for (let i = 0; i < data.length; i++) {
    data[i] = image.data[i]! + (random() * 2 - 1) * amplitude;
  }
  return { width: image.width, height: image.height, data };
}

/** RGBA pixels, shaped like the `ImageData` a canvas returns. */
export function toRgba(image: GrayImage): {
  width: number;
  height: number;
  data: Uint8ClampedArray;
} {
  const data = new Uint8ClampedArray(image.width * image.height * 4);
  for (let i = 0; i < image.data.length; i++) {
    const value = image.data[i]!;
    data[i * 4] = value;
    data[i * 4 + 1] = value;
    data[i * 4 + 2] = value;
    data[i * 4 + 3] = 255;
  }
  return { width: image.width, height: image.height, data };
}

/**
 * YUV4MPEG2 (4:2:0) video of `frames` copies of a grayscale image, the format Chromium's
 * `--use-file-for-fake-video-capture` plays in a loop.
 */
export function toY4m(image: GrayImage, frames = 2): Uint8Array {
  const header = new TextEncoder().encode(
    `YUV4MPEG2 W${image.width} H${image.height} F30:1 Ip A1:1 C420jpeg\n`,
  );
  const frameHeader = new TextEncoder().encode("FRAME\n");
  const chroma = (image.width / 2) * (image.height / 2);
  const frameSize = frameHeader.length + image.data.length + chroma * 2;
  const out = new Uint8Array(header.length + frameSize * frames);
  out.set(header, 0);
  let offset = header.length;
  for (let frame = 0; frame < frames; frame++) {
    out.set(frameHeader, offset);
    offset += frameHeader.length;
    out.set(image.data, offset);
    offset += image.data.length;
    out.fill(128, offset, offset + chroma * 2);
    offset += chroma * 2;
  }
  return out;
}
