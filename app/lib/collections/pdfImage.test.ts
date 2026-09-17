import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "zlib";
import {
  decodeImageForPdf,
  decodeLogoUrlForPdf,
  fitLetterLogo,
  imageKindFromBytes,
  readLogoBytes,
} from "./pdfImage";

function pngChunk(type: string, data: Buffer) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(0, 8 + data.length);
  return out;
}

function rgbPng(width: number, height: number, rgb: Buffer) {
  const raw = Buffer.alloc(height * (width * 3 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0;
    rgb.copy(raw, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAf/2gAIAQEAAQUCf//Z",
  "base64"
);

test("fitLetterLogo scales into the header box", function () {
  assert.deepEqual(fitLetterLogo(280, 96), { w: 140, h: 48 });
  assert.deepEqual(fitLetterLogo(40, 20), { w: 40, h: 20 });
  assert.deepEqual(fitLetterLogo(0, 10), { w: 0, h: 0 });
});

test("decode PNG RGB for PDF Flate image", function () {
  const png = rgbPng(2, 1, Buffer.from([255, 0, 0, 0, 255, 0]));
  assert.equal(imageKindFromBytes(png), "png");
  const logo = decodeImageForPdf(png);
  assert.ok(logo);
  assert.equal(logo!.width, 2);
  assert.equal(logo!.height, 1);
  assert.equal(logo!.filter, "FlateDecode");
  assert.equal(logo!.colorSpace, "DeviceRGB");
  assert.ok(logo!.bytes.length > 0);
});

test("decode JPEG keeps DCT bytes", function () {
  assert.equal(imageKindFromBytes(TINY_JPEG), "jpeg");
  const logo = decodeImageForPdf(TINY_JPEG);
  assert.ok(logo);
  assert.equal(logo!.width, 1);
  assert.equal(logo!.height, 1);
  assert.equal(logo!.filter, "DCTDecode");
  assert.equal(logo!.bytes.equals(TINY_JPEG), true);
});

test("garbage and empty images are skipped", function () {
  assert.equal(decodeImageForPdf(Buffer.from("not-an-image")), null);
  assert.equal(decodeImageForPdf(Buffer.alloc(0)), null);
  assert.equal(decodeImageForPdf(null), null);
});

test("data URL bytes decode for PDF", async function () {
  const png = rgbPng(1, 1, Buffer.from([10, 20, 30]));
  const url = "data:image/png;base64," + png.toString("base64");
  const bytes = await readLogoBytes(url);
  assert.ok(bytes);
  const logo = await decodeLogoUrlForPdf(url);
  assert.ok(logo);
  assert.equal(logo!.width, 1);
  assert.equal(logo!.height, 1);
});

test("non-https logo URLs are not fetched", async function () {
  assert.equal(await readLogoBytes("http://example.com/x.png"), null);
  assert.equal(await readLogoBytes("javascript:alert(1)"), null);
});
