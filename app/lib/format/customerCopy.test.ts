import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";

const ROOT = process.cwd();
const TSX_FORBIDDEN = [
  /TODO\(backend\)/i,
  /nte_invoice_h/i,
  /nte_invoice_d/i,
  /nte_so_h/i,
  /nte_po_h/i,
  /nte_po_d/i,
  /nte_po_receipts/i,
  /NTE_INVENTORY/i,
  /Power BI/i,
  /WRITER\.NAME/,
  /YEARMONTH/,
  /OVERALL\.RANK/,
  /LINE\.EXT/,
  /LINE\.NET\.GP/,
  /QTY\.SHP/,
  /PROD#/,
];

const LIB_FORBIDDEN = [/nte_/i, /NTE_/, /Power BI/i, /TODO\(backend\)/i];

function shouldScanTsx(rel: string): boolean {
  if (rel.indexOf(".test.") >= 0) return false;
  if (rel.indexOf("app/admin/") === 0) return false;
  if (rel.indexOf("app/master-settings/") === 0) return false;
  if (rel.indexOf("app/lib/help/") === 0 && rel.endsWith(".ts")) return true;
  return rel.endsWith(".tsx");
}

function shouldScanLib(rel: string): boolean {
  if (rel.indexOf(".test.") >= 0) return false;
  if (!rel.startsWith("app/lib/")) return false;
  if (!rel.endsWith(".ts") || rel.endsWith(".d.ts")) return false;
  if (rel.indexOf("app/lib/help/") === 0) return false;
  return true;
}

function walk(dir: string, out: string[], keep: (rel: string) => boolean) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, out, keep);
    } else if (entry.isFile()) {
      const rel = path.relative(ROOT, full).replace(/\\/g, "/");
      if (keep(rel)) out.push(rel);
    }
  }
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

function extractStringLiterals(src: string): string[] {
  const out: string[] = [];
  const re = /(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(src))) out.push(match[2]);
  return out;
}

function looksLikeSql(value: string): boolean {
  const text = String(value || "");
  if (/public\s*\.\s*"?nte_/i.test(text) || /::\s*text\b/i.test(text)) return true;
  if (/^\s*(SUM|MAX)\s*\(/i.test(text) || /\bSUM\s*\(\s*nte_/i.test(text) || /\bMAX\s*\(/i.test(text)) return true;
  if (/\bSELECT\b/i.test(text)) return true;
  if (/\bFROM\s+(public\.|nte_)/i.test(text)) return true;
  if (/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|GRANT)\b/i.test(text)) return true;
  if (/\b(INNER JOIN|LEFT JOIN|\bJOIN\b)\b/i.test(text)) return true;
  if (/\b(COALESCE|NULLIF|REGEXP_REPLACE|information_schema)\b/i.test(text)) return true;
  if (/\bAS\s+nte_/i.test(text)) return true;
  return false;
}

function looksLikeSchemaIdent(value: string): boolean {
  const text = String(value || "").trim();
  if (!text) return true;
  if (/^(nte_|NTE_|public\.)/.test(text) && !/\s/.test(text)) return true;
  if (/^[A-Za-z0-9_."#]+$/.test(text)) return true;
  return /^nte_[A-Za-z0-9_]+(?:\.[A-Za-z0-9_."#]+|\s+[A-Za-z0-9_."#.*/|+-]+)+$/i.test(text);
}

function isInternalTracker(value: string): boolean {
  return /^TODO\(backend\)/i.test(String(value || "").trim());
}

test("customer-facing source does not mention backend tables, TODO notes, or raw field keys", function () {
  const files: string[] = [];
  walk(path.join(ROOT, "app"), files, shouldScanTsx);
  assert.ok(files.length > 20, "expected to scan customer-facing files");
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const text = fs.readFileSync(path.join(ROOT, files[i]), "utf8");
    for (let j = 0; j < TSX_FORBIDDEN.length; j++) {
      if (TSX_FORBIDDEN[j].test(text)) hits.push(files[i] + " → " + TSX_FORBIDDEN[j]);
    }
  }
  assert.deepEqual(hits, []);
});

test("customer-visible lib copy does not mention nte_ / NTE_ / Power BI / TODO(backend)", function () {
  const files: string[] = [];
  walk(path.join(ROOT, "app/lib"), files, shouldScanLib);
  assert.ok(files.length > 20, "expected to scan app/lib typescript");
  const hits: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const literals = extractStringLiterals(stripComments(fs.readFileSync(path.join(ROOT, files[i]), "utf8")));
    for (let j = 0; j < literals.length; j++) {
      const value = literals[j];
      if (looksLikeSql(value) || looksLikeSchemaIdent(value) || isInternalTracker(value)) continue;
      for (let k = 0; k < LIB_FORBIDDEN.length; k++) {
        if (!LIB_FORBIDDEN[k].test(value)) continue;
        hits.push(files[i] + " → " + JSON.stringify(value).slice(0, 160));
        break;
      }
    }
  }
  assert.deepEqual(hits, []);
});
