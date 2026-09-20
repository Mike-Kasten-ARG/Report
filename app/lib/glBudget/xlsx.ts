import { inflateRawSync } from "zlib";

export type XlsxTable = {
  headers: string[];
  rows: string[][];
};

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const OLE_SIG = [0xd0, 0xcf, 0x11, 0xe0];

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function decodeXml(text: string) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#10;/g, "\n")
    .replace(/&#13;/g, "\r")
    .replace(/&#x([0-9a-fA-F]+);/g, function (_m, hex) {
      const n = parseInt(hex, 16);
      return n ? String.fromCharCode(n) : "";
    })
    .replace(/&#([0-9]+);/g, function (_m, dec) {
      const n = parseInt(dec, 10);
      return n ? String.fromCharCode(n) : "";
    })
    .replace(/&amp;/g, "&");
}

function findEocd(buf: Buffer) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) return i;
  }
  return -1;
}

function inflateZip(method: number, data: Buffer) {
  if (method === 0) return data;
  if (method === 8) return inflateRawSync(data);
  throw new Error("Excel workbook uses an unsupported zip compression");
}

function readZipEntries(buf: Buffer) {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error("Not a valid Excel workbook (.xlsx)");
  const count = buf.readUInt16LE(eocd + 8);
  let offset = buf.readUInt32LE(eocd + 16);
  const files: Record<string, Buffer> = {};
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(offset) !== CENTRAL_SIG) throw new Error("Excel workbook zip directory is damaged");
    const method = buf.readUInt16LE(offset + 10);
    const compSize = buf.readUInt32LE(offset + 20);
    const nameLen = buf.readUInt16LE(offset + 28);
    const extraLen = buf.readUInt16LE(offset + 30);
    const commentLen = buf.readUInt16LE(offset + 32);
    const localOff = buf.readUInt32LE(offset + 42);
    const name = buf.slice(offset + 46, offset + 46 + nameLen).toString("utf8");
    if (buf.readUInt32LE(localOff) !== LOCAL_SIG) throw new Error("Excel workbook zip entry is damaged");
    const localNameLen = buf.readUInt16LE(localOff + 26);
    const localExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + localNameLen + localExtraLen;
    const compressed = buf.slice(dataStart, dataStart + compSize);
    files[name] = inflateZip(method, compressed);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

function colIndex(ref: string) {
  const m = String(ref || "").match(/^([A-Z]+)/i);
  if (!m) return 0;
  const letters = m[1].toUpperCase();
  let n = 0;
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
  return n - 1;
}

function parseSharedStrings(xml: string) {
  const out: string[] = [];
  const chunks = xml.split(/<si[\s>]/i);
  for (let i = 1; i < chunks.length; i++) {
    const part = chunks[i];
    const texts: string[] = [];
    const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gi;
    let match: RegExpExecArray | null;
    while ((match = re.exec(part))) texts.push(decodeXml(match[1]));
    out.push(texts.join(""));
  }
  return out;
}

function cellText(xml: string, shared: string[]) {
  const tMatch = xml.match(/\bt="([^"]+)"/);
  const kind = tMatch ? tMatch[1] : "";
  if (kind === "inlineStr" || kind === "str") {
    const inline = xml.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/i);
    return inline ? decodeXml(inline[1]) : "";
  }
  const vMatch = xml.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/i);
  const raw = vMatch ? decodeXml(vMatch[1]) : "";
  if (kind === "s") {
    const idx = parseInt(raw, 10);
    return Number.isFinite(idx) && shared[idx] != null ? shared[idx] : "";
  }
  if (kind === "b") return raw === "1" ? "TRUE" : "FALSE";
  return raw;
}

function parseSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    const rowXml = rowMatch[1];
    const cells: string[] = [];
    const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/gi;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowXml))) {
      const attrs = cellMatch[1] || cellMatch[3] || "";
      const body = cellMatch[2] || "";
      const refMatch = attrs.match(/\br="([^"]+)"/);
      const idx = refMatch ? colIndex(refMatch[1]) : cells.length;
      while (cells.length < idx) cells.push("");
      cells[idx] = str(cellText("<c " + attrs + ">" + body + "</c>", shared));
    }
    rows.push(cells);
  }
  return rows;
}

function firstSheetPath(files: Record<string, Buffer>) {
  const workbook = files["xl/workbook.xml"] ? files["xl/workbook.xml"].toString("utf8") : "";
  const rels = files["xl/_rels/workbook.xml.rels"] ? files["xl/_rels/workbook.xml.rels"].toString("utf8") : "";
  const sheetMatch = workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/i);
  const rid = sheetMatch ? sheetMatch[1] : "";
  if (rid && rels) {
    const relRe = new RegExp('<Relationship\\b[^>]*\\bId="' + rid + '"[^>]*\\bTarget="([^"]+)"', "i");
    const hit = rels.match(relRe);
    if (hit) {
      const target = hit[1].replace(/^\//, "");
      const path = target.indexOf("xl/") === 0 ? target : "xl/" + target.replace(/^\.\//, "");
      if (files[path]) return path;
    }
  }
  const names = Object.keys(files).filter(function (name) {
    return /^xl\/worksheets\/sheet\d+\.xml$/i.test(name);
  });
  names.sort();
  return names[0] || "";
}

export function isXlsxBuffer(buf: Buffer) {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
}

export function isLegacyXlsBuffer(buf: Buffer) {
  if (buf.length < 8) return false;
  for (let i = 0; i < OLE_SIG.length; i++) {
    if (buf[i] !== OLE_SIG[i]) return false;
  }
  return true;
}

export function parseXlsxTable(buf: Buffer): XlsxTable {
  if (isLegacyXlsBuffer(buf)) {
    throw new Error("Old .xls workbooks are not supported. Save as .xlsx or CSV.");
  }
  if (!isXlsxBuffer(buf)) {
    throw new Error("File is not an Excel workbook (.xlsx)");
  }
  const files = readZipEntries(buf);
  const sharedXml = files["xl/sharedStrings.xml"] ? files["xl/sharedStrings.xml"].toString("utf8") : "";
  const shared = sharedXml ? parseSharedStrings(sharedXml) : [];
  const sheetPath = firstSheetPath(files);
  if (!sheetPath || !files[sheetPath]) throw new Error("Excel workbook has no worksheet");
  const grid = parseSheet(files[sheetPath].toString("utf8"), shared);
  if (!grid.length) return { headers: [], rows: [] };
  let width = 0;
  for (let r = 0; r < grid.length; r++) {
    if (grid[r].length > width) width = grid[r].length;
  }
  const headers: string[] = [];
  for (let c = 0; c < width; c++) headers.push(str(grid[0][c]));
  while (headers.length && !headers[headers.length - 1]) headers.pop();
  const body: string[][] = [];
  for (let r = 1; r < grid.length; r++) {
    const lined: string[] = [];
    let empty = true;
    for (let c = 0; c < headers.length; c++) {
      const v = str(grid[r][c]);
      if (v) empty = false;
      lined.push(v);
    }
    if (!empty) body.push(lined);
  }
  return { headers: headers, rows: body };
}

export function looksLikeZipText(text: string) {
  return /^PK[\u0001-\u0014]/.test(String(text || ""));
}
