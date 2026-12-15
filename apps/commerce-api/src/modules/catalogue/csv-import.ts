import type { CatalogueService, ProductRecord } from "./catalogue-service.js";

/**
 * Bulk Catalogue CSV Import Engine (V1.3 Section 05)
 * Supports column mapping, dry-run validation, duplicate SKU detection,
 * net/gross weight verification, integer-paise parsing, and per-row error reporting.
 */

export interface CsvRowError {
  row_number: number;
  sku: string;
  field: string;
  message: string;
}

export interface CsvImportSummary {
  dry_run: boolean;
  total_rows: number;
  valid_rows: number;
  imported_rows: number;
  errors: CsvRowError[];
}

function parseCsvLines(csvText: string): string[][] {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line) => {
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

/**
 * Expected headers (case-insensitive):
 * sku,name,slug,category_id,label,net_weight_g,gross_weight_g,mrp_paise,price_paise,hsn_code,gst_rate_bps,origin,grade
 */
export function runCatalogueCsvImport(params: {
  csv_text: string;
  catalogue: CatalogueService;
  dry_run: boolean;
}): CsvImportSummary {
  const rows = parseCsvLines(params.csv_text);
  if (rows.length < 2) {
    return {
      dry_run: params.dry_run,
      total_rows: 0,
      valid_rows: 0,
      imported_rows: 0,
      errors: [{ row_number: 1, sku: "", field: "header", message: "CSV must contain a header and at least one data row." }],
    };
  }

  const headers = rows[0]!.map((h) => h.toLowerCase());
  const idx = (col: string) => headers.indexOf(col);
  const requiredCols = [
    "sku",
    "name",
    "slug",
    "category_id",
    "label",
    "net_weight_g",
    "gross_weight_g",
    "mrp_paise",
    "price_paise",
    "hsn_code",
    "gst_rate_bps",
  ];

  const missingHeader = requiredCols.find((c) => idx(c) === -1);
  if (missingHeader) {
    return {
      dry_run: params.dry_run,
      total_rows: rows.length - 1,
      valid_rows: 0,
      imported_rows: 0,
      errors: [
        {
          row_number: 1,
          sku: "",
          field: missingHeader,
          message: `Missing required CSV column: ${missingHeader}`,
        },
      ],
    };
  }

  const errors: CsvRowError[] = [];
  const seenSkusInBatch = new Set<string>();
  const stagedProducts: ProductRecord[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!;
    const rowNum = r + 1;
    const get = (col: string) => row[idx(col)] ?? "";

    const sku = get("sku").toUpperCase();
    const name = get("name");
    const slug = get("slug");
    const categoryId = get("category_id");
    const label = get("label");
    const netWeightG = Number(get("net_weight_g"));
    const grossWeightG = Number(get("gross_weight_g"));
    const mrpPaise = Number(get("mrp_paise"));
    const pricePaise = Number(get("price_paise"));
    const hsnCode = get("hsn_code");
    const gstRateBps = Number(get("gst_rate_bps"));
    const origin = get("origin") || "India";
    const grade = get("grade") || "Standard";

    if (!sku) {
      errors.push({ row_number: rowNum, sku, field: "sku", message: "SKU is required." });
      continue;
    }
    if (seenSkusInBatch.has(sku)) {
      errors.push({ row_number: rowNum, sku, field: "sku", message: `Duplicate SKU in CSV batch: ${sku}` });
      continue;
    }
    if (!Number.isFinite(netWeightG) || netWeightG <= 0 || !Number.isFinite(grossWeightG) || grossWeightG < netWeightG) {
      errors.push({
        row_number: rowNum,
        sku,
        field: "gross_weight_g",
        message: "Gross weight must be >= net weight (> 0g).",
      });
      continue;
    }
    if (!Number.isInteger(mrpPaise) || !Number.isInteger(pricePaise) || pricePaise < 0 || mrpPaise < pricePaise) {
      errors.push({
        row_number: rowNum,
        sku,
        field: "price_paise",
        message: "MRP and price must be non-negative integer paise with MRP >= price.",
      });
      continue;
    }
    if (!Number.isInteger(gstRateBps) || gstRateBps < 0 || gstRateBps > 2800) {
      errors.push({
        row_number: rowNum,
        sku,
        field: "gst_rate_bps",
        message: "GST rate must be integer basis points between 0 and 2800.",
      });
      continue;
    }

    seenSkusInBatch.add(sku);
    stagedProducts.push({
      id: `prod_${slug}`,
      slug,
      name,
      category_id: categoryId,
      status: "draft", // Imported items start as draft until reviewed
      aliases: [name.toLowerCase()],
      description: `${name} (${label})`,
      food_profile: {
        ingredients: name,
        allergens: "Packed in a facility handling tree nuts.",
        storage: "Store in a cool, dry place.",
        shelf_life: "6 months",
        origin,
        grade,
        fssai_verified_date: new Date().toISOString().slice(0, 10),
      },
      variants: [
        {
          id: `var_${sku.toLowerCase()}`,
          sku,
          barcode: null,
          label,
          net_weight_g: netWeightG,
          gross_weight_g: grossWeightG,
          mrp_paise: mrpPaise,
          price_paise: pricePaise,
          hsn_code: hsnCode,
          gst_rate_bps: gstRateBps,
          archived: false,
        },
      ],
    });
  }

  let importedRows = 0;
  if (!params.dry_run) {
    for (let i = 0; i < stagedProducts.length; i++) {
      const prod = stagedProducts[i]!;
      try {
        params.catalogue.upsertProduct(prod);
        importedRows += 1;
      } catch (err) {
        errors.push({
          row_number: i + 2,
          sku: prod.variants[0]?.sku ?? "",
          field: "sku",
          message: err instanceof Error ? err.message : "Failed to import product",
        });
      }
    }
  }

  return {
    dry_run: params.dry_run,
    total_rows: rows.length - 1,
    valid_rows: stagedProducts.length,
    imported_rows: importedRows,
    errors,
  };
}
