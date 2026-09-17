import { deflateSync, inflateSync } from "zlib";

export type LetterPdfLogo = {
  width: number;
  height: number;
  bytes: Buffer;
  filter: "DCTDecode" | "FlateDecode";
  colorSpace: "DeviceRGB" | "DeviceGray";
};

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_PIXELS = 2_000_000;
const MAX_EDGE = 4000;

export function isJpegBytes(bytes: Buffer): boolean {
  return !!(bytes && bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
}

export function isPngBytes(bytes: Buffer): boolean {
  return !!(bytes && bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIG));
}

export function imageKindFromBytes(bytes: Buffer): "jpeg" | "png" | null {
  if (isJpegBytes(bytes)) return "jpeg";
  if (isPngBytes(bytes)) return "png";
  return null;
}

function readJpegSize(bytes: Buffer): { width: number; height: number; components: number } | null {
  let i = 2;
  while (i < bytes.length - 9) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    if (marker === 0x00 || marker === 0xff) {
      i += 1;
      continue;
    }
    if (i + 3 >= bytes.length) return null;
    const len = bytes.readUInt16BE(i + 2);
    if (len < 2) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      if (i + 9 >= bytes.length) return null;
      const height = bytes.readUInt16BE(i + 5);
      const width = bytes.readUInt16BE(i + 7);
      const components = bytes[i + 9];
      if (!width || !height || !components) return null;
      return { width: width, height: height, components: components };
    }
    i += 2 + len;
  }
  return null;
}

function decodeJpeg(bytes: Buffer): LetterPdfLogo | null {
  const size = readJpegSize(bytes);
  if (!size) return null;
  if (size.width > MAX_EDGE || size.height > MAX_EDGE || size.width * size.height > MAX_PIXELS) return null;
  return {
    width: size.width,
    height: size.height,
    bytes: bytes,
    filter: "DCTDecode",
    colorSpace: size.components === 1 ? "DeviceGray" : "DeviceRGB",
  };
}

type PngChunk = { type: string; data: Buffer };

function readPngChunks(bytes: Buffer): PngChunk[] {
  const chunks: PngChunk[] = [];
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len = bytes.readUInt32BE(offset);
    if (offset + 12 + len > bytes.length) break;
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    chunks.push({ type: type, data: bytes.subarray(offset + 8, offset + 8 + len) });
    offset += 12 + len;
    if (type === "IEND") break;
  }
  return chunks;
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilterPng(inflated: Buffer, width: number, height: number, bpp: number): Buffer | null {
  const stride = width * bpp;
  const expected = height * (stride + 1);
  if (inflated.length < expected) return null;
  const out = Buffer.alloc(stride * height);
  let src = 0;
  let dest = 0;
  for (let y = 0; y < height; y++) {
    const filter = inflated[src++];
    for (let x = 0; x < stride; x++) {
      const raw = inflated[src++];
      const left = x >= bpp ? out[dest + x - bpp] : 0;
      const up = y > 0 ? out[dest + x - stride] : 0;
      const upLeft = y > 0 && x >= bpp ? out[dest + x - stride - bpp] : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 255;
      else if (filter === 2) val = (raw + up) & 255;
      else if (filter === 3) val = (raw + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) val = (raw + paeth(left, up, upLeft)) & 255;
      else if (filter !== 0) return null;
      out[dest + x] = val;
    }
    dest += stride;
  }
  return out;
}

function compositeWhite(px: number, alpha: number) {
  if (alpha >= 255) return px;
  if (alpha <= 0) return 255;
  return Math.round((px * alpha + 255 * (255 - alpha)) / 255);
}

function decodePng(bytes: Buffer): LetterPdfLogo | null {
  const chunks = readPngChunks(bytes);
  let ihdr: Buffer | null = null;
  let plte: Buffer | null = null;
  const idat: Buffer[] = [];
  for (let i = 0; i < chunks.length; i++) {
    if (chunks[i].type === "IHDR") ihdr = chunks[i].data;
    else if (chunks[i].type === "PLTE") plte = chunks[i].data;
    else if (chunks[i].type === "IDAT") idat.push(chunks[i].data);
  }
  if (!ihdr || ihdr.length < 13 || !idat.length) return null;
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colorType = ihdr[9];
  const compression = ihdr[10];
  const filter = ihdr[11];
  const interlace = ihdr[12];
  if (bitDepth !== 8 || compression !== 0 || filter !== 0 || interlace !== 0) return null;
  if (!width || !height || width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS) return null;
  let bpp = 0;
  if (colorType === 0) bpp = 1;
  else if (colorType === 2) bpp = 3;
  else if (colorType === 3) bpp = 1;
  else if (colorType === 4) bpp = 2;
  else if (colorType === 6) bpp = 4;
  else return null;
  if (colorType === 3 && (!plte || plte.length < 3 || plte.length % 3 !== 0)) return null;
  let inflated: Buffer;
  try {
    inflated = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const raw = unfilterPng(inflated, width, height, bpp);
  if (!raw) return null;
  const rgb = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    let r = 0;
    let g = 0;
    let b = 0;
    if (colorType === 0) {
      r = g = b = raw[i];
    } else if (colorType === 2) {
      r = raw[i * 3];
      g = raw[i * 3 + 1];
      b = raw[i * 3 + 2];
    } else if (colorType === 3 && plte) {
      const idx = raw[i] * 3;
      r = plte[idx] || 0;
      g = plte[idx + 1] || 0;
      b = plte[idx + 2] || 0;
    } else if (colorType === 4) {
      const a = raw[i * 2 + 1];
      r = g = b = compositeWhite(raw[i * 2], a);
    } else if (colorType === 6) {
      const a = raw[i * 4 + 3];
      r = compositeWhite(raw[i * 4], a);
      g = compositeWhite(raw[i * 4 + 1], a);
      b = compositeWhite(raw[i * 4 + 2], a);
    }
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
  }
  return {
    width: width,
    height: height,
    bytes: deflateSync(rgb),
    filter: "FlateDecode",
    colorSpace: "DeviceRGB",
  };
}

/** Decode JPEG (as-is DCT) or PNG (RGB Flate) for the letter PDF writer. Invalid → null. */
export function decodeImageForPdf(bytes: Buffer | Uint8Array | null | undefined): LetterPdfLogo | null {
  if (!bytes || !bytes.length) return null;
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  try {
    if (isJpegBytes(buf)) return decodeJpeg(buf);
    if (isPngBytes(buf)) return decodePng(buf);
  } catch {
    return null;
  }
  return null;
}

export function fitLetterLogo(
  width: number,
  height: number,
  maxW = 140,
  maxH = 48
): { w: number; h: number } {
  const w = Number(width);
  const h = Number(height);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return { w: 0, h: 0 };
  const scale = Math.min(maxW / w, maxH / h, 1);
  return {
    w: Math.max(1, Math.round(w * scale * 10) / 10),
    h: Math.max(1, Math.round(h * scale * 10) / 10),
  };
}

export async function readLogoBytes(url: string): Promise<Buffer | null> {
  const raw = String(url || "").trim();
  if (!raw) return null;
  if (raw.indexOf("data:image/") === 0) {
    const comma = raw.indexOf(",");
    if (comma < 0) return null;
    try {
      const buf = Buffer.from(raw.slice(comma + 1), "base64");
      return buf.length ? buf : null;
    } catch {
      return null;
    }
  }
  if (!/^https:\/\//i.test(raw)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(function () {
    ctrl.abort();
  }, 4000);
  try {
    const res = await fetch(raw, { signal: ctrl.signal, redirect: "follow" });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 800000) return null;
    return buf;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function decodeLogoUrlForPdf(url: string): Promise<LetterPdfLogo | null> {
  const bytes = await readLogoBytes(url);
  if (!bytes) return null;
  return decodeImageForPdf(bytes);
}
