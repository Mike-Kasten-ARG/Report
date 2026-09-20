function crc32(buf: Buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStore(files: { name: string; data: Buffer }[]) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (let i = 0; i < files.length; i++) {
    const name = Buffer.from(files[i].name, "utf8");
    const data = files[i].data;
    const crc = crc32(data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    name.copy(local, 30);
    locals.push(local, data);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centrals.reduce((sum, buf) => sum + buf.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat(locals.concat(centrals, [eocd]));
}

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function rawSheetName(name: string) {
  const cleaned = String(name || "")
    .replace(/[:\\/?*\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "Raw Data").slice(0, 31);
}

function uniqueSheetName(name: string, used: Record<string, boolean>) {
  let base = rawSheetName(name);
  let out = base;
  let n = 2;
  while (used[out.toLowerCase()]) {
    const suffix = " " + n;
    out = (base.slice(0, Math.max(1, 31 - suffix.length)) + suffix).slice(0, 31);
    n += 1;
  }
  used[out.toLowerCase()] = true;
  return out;
}

function safeSheetName(name: string) {
  return xmlEscape(rawSheetName(name));
}

function colLetter(index: number) {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function cellXml(row: number, col: number, value: any, format?: string) {
  const ref = colLetter(col) + String(row);
  if (value == null || value === "") return `<c r="${ref}"/>`;
  if (format === "money" || format === "number") {
    const n = Number(value);
    if (!Number.isFinite(n)) return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(String(value))}</t></is></c>`;
    return `<c r="${ref}" t="n"><v>${n}</v></c>`;
  }
  if (format === "date") {
    const text = String(value);
    const day = /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
    return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(day)}</t></is></c>`;
  }
  return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(String(value))}</t></is></c>`;
}

function sheetXml(columns: { key: string; label: string; format?: string }[], rows: any[], note?: string) {
  const lines = ["<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>"];
  lines.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>');
  const headerCells = columns.map((col, i) => cellXml(1, i, col.label));
  lines.push(`<row r="1">${headerCells.join("")}</row>`);
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const cells = columns.map((col, i) => cellXml(r + 2, i, row[col.key], col.format));
    lines.push(`<row r="${r + 2}">${cells.join("")}</row>`);
  }
  if (note && columns.length) {
    const n = rows.length + 3;
    lines.push(`<row r="${n}">${cellXml(n, 0, note)}</row>`);
  }
  lines.push("</sheetData></worksheet>");
  return lines.join("");
}

export type XlsxSheet = {
  sheetName?: string;
  columns: { key: string; label: string; format?: string }[];
  rows: any[];
  note?: string;
};

export function buildXlsxWorkbook(options: { sheets: XlsxSheet[] }) {
  const incoming = options.sheets && options.sheets.length ? options.sheets : [{ columns: [], rows: [] }];
  const used: Record<string, boolean> = {};
  const sheets = incoming.map(function (sheet, i) {
    return {
      name: uniqueSheetName(sheet.sheetName || "Sheet" + (i + 1), used),
      columns: sheet.columns || [],
      rows: sheet.rows || [],
      note: sheet.note,
    };
  });

  const typeOverrides: string[] = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
  ];
  const rels: string[] = [];
  const workbookSheets: string[] = [];
  const files: { name: string; data: Buffer }[] = [];

  for (let i = 0; i < sheets.length; i++) {
    const id = i + 1;
    const rId = "rId" + id;
    const part = "worksheets/sheet" + id + ".xml";
    typeOverrides.push(
      '<Override PartName="/xl/' +
        part +
        '" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    );
    rels.push(
      '<Relationship Id="' +
        rId +
        '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="' +
        part +
        '"/>'
    );
    workbookSheets.push(
      '<sheet name="' + xmlEscape(sheets[i].name) + '" sheetId="' + id + '" r:id="' + rId + '"/>'
    );
    files.push({
      name: "xl/" + part,
      data: Buffer.from(sheetXml(sheets[i].columns, sheets[i].rows, sheets[i].note), "utf8"),
    });
  }

  files.unshift(
    {
      name: "[Content_Types].xml",
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
          '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
          '  <Default Extension="xml" ContentType="application/xml"/>\n' +
          "  " +
          typeOverrides.join("\n  ") +
          "\n</Types>",
        "utf8"
      ),
    },
    {
      name: "_rels/.rels",
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
          '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>\n' +
          "</Relationships>",
        "utf8"
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
          "  " +
          rels.join("\n  ") +
          "\n</Relationships>",
        "utf8"
      ),
    },
    {
      name: "xl/workbook.xml",
      data: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\n' +
          "  <sheets>" +
          workbookSheets.join("") +
          "</sheets>\n" +
          "</workbook>",
        "utf8"
      ),
    }
  );
  return zipStore(files);
}

export function buildXlsxBuffer(options: {
  sheetName?: string;
  columns: { key: string; label: string; format?: string }[];
  rows: any[];
  note?: string;
}) {
  return buildXlsxWorkbook({
    sheets: [
      {
        sheetName: options.sheetName || "Raw Data",
        columns: options.columns,
        rows: options.rows,
        note: options.note,
      },
    ],
  });
}
