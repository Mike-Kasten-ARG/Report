// lib/table-map.js — Maps DDI Inform ERP filenames to PostgreSQL table names

const TABLE_MAP = {
  "nte_gl_group":                     "nte_gl_group",
  "nte_glb":                          "nte_glb",
  "nte_inventory_status":             "nte_inventory_status",
  "nte_inventory_transfers":          "nte_inventory_transfers",
  "nte_inventory_value":              "nte_inventory_value",
  "nte_invoice_d":                    "nte_invoice_d",
  "nte_invoice_h":                    "nte_invoice_h",
  "nte_accounting_invoice_paid":      "nte_accounting_invoice_paid",
  "nte_accounting_open_ap":           "nte_accounting_open_ap",
  "nte_accounting_open_ar":           "nte_accounting_open_ar",
  "nte_accounting_payments_ap":       "nte_accounting_payments_ap",
  "nte_accounting_payments_ar":       "nte_accounting_payments_ar",
  "nte_so_h":                         "nte_so_h",
  "nte_so_d":                         "nte_so_d",
  "nte_quotes_h":                     "nte_quotes_h",
  "nte_quotes_d":                     "nte_quotes_d",
  "nte_quotes_converted":             "nte_quotes_converted",
  "nte_po_h":                         "nte_po_h",
  "nte_po_d":                         "nte_po_d",
  "nte_po_links":                     "nte_po_links",
  "nte_po_receipts":                  "nte_po_receipts",
  "terms_csv":                        "terms_csv",
};

function getTableName(filename) {
  if (!filename) throw new Error("filename is required");

  // Normalize: remove extension, lowercase, replace dots/dashes with underscore
  const stem = filename
    .replace(/\.(txt|csv)$/i, "")
    .replace(/\.[a-z0-9]+$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");

  const table = TABLE_MAP[stem];
  if (!table) {
    throw new Error(`Unknown file type: ${filename} (stem: ${stem}). Known: ${Object.keys(TABLE_MAP).join(", ")}`);
  }

  return table;
}

function getKnownFiles() {
  return Object.keys(TABLE_MAP);
}

module.exports = { getTableName, getKnownFiles };
