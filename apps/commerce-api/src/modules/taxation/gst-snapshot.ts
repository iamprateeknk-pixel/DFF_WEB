import { PaiseSchema } from "@dff/validation";

export interface GstLineInput {
  sku: string;
  hsn_code: string;
  quantity: number;
  unit_price_paise: number;
  discount_paise: number;
  gst_rate_bps: number; // e.g., 500 = 5.00%, 1200 = 12.00%, 1800 = 18.00%
  price_includes_tax: boolean;
}

export interface GstLineSnapshot {
  sku: string;
  hsn_code: string;
  quantity: number;
  taxable_value_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_tax_paise: number;
  line_total_paise: number;
  gst_rate_bps: number;
}

export interface GstInvoiceSnapshot {
  seller_state_code: string;
  buyer_state_code: string;
  supply_type: "intra_state" | "inter_state";
  lines: GstLineSnapshot[];
  taxable_total_paise: number;
  cgst_total_paise: number;
  sgst_total_paise: number;
  igst_total_paise: number;
  tax_total_paise: number;
  grand_total_paise: number;
}

/**
 * Immutable GST Invoice Snapshot Calculator (V1.3 Section 08 & ADR-0003).
 * Uses integer paise and basis points (10000 bps = 100%) to prevent float drift.
 */
export function buildGstInvoiceSnapshot(
  sellerStateCode: string,
  buyerStateCode: string,
  inputs: ReadonlyArray<GstLineInput>,
): GstInvoiceSnapshot {
  const isIntraState =
    sellerStateCode.trim().toUpperCase() === buyerStateCode.trim().toUpperCase();
  const supplyType = isIntraState ? "intra_state" : "inter_state";

  const lines: GstLineSnapshot[] = inputs.map((line) => {
    const unitPrice = PaiseSchema.parse(line.unit_price_paise);
    const discount = PaiseSchema.parse(line.discount_paise);
    const grossLine = unitPrice * line.quantity;
    const netAmount = Math.max(0, grossLine - discount);

    let taxableValue: number;
    let totalTax: number;

    if (line.price_includes_tax) {
      taxableValue = Math.round((netAmount * 10000) / (10000 + line.gst_rate_bps));
      totalTax = netAmount - taxableValue;
    } else {
      taxableValue = netAmount;
      totalTax = Math.round((taxableValue * line.gst_rate_bps) / 10000);
    }

    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (isIntraState) {
      cgst = Math.floor(totalTax / 2);
      sgst = totalTax - cgst;
    } else {
      igst = totalTax;
    }

    return {
      sku: line.sku,
      hsn_code: line.hsn_code,
      quantity: line.quantity,
      taxable_value_paise: taxableValue,
      cgst_paise: cgst,
      sgst_paise: sgst,
      igst_paise: igst,
      total_tax_paise: totalTax,
      line_total_paise: taxableValue + totalTax,
      gst_rate_bps: line.gst_rate_bps,
    };
  });

  const taxable_total_paise = lines.reduce((sum, l) => sum + l.taxable_value_paise, 0);
  const cgst_total_paise = lines.reduce((sum, l) => sum + l.cgst_paise, 0);
  const sgst_total_paise = lines.reduce((sum, l) => sum + l.sgst_paise, 0);
  const igst_total_paise = lines.reduce((sum, l) => sum + l.igst_paise, 0);
  const tax_total_paise = cgst_total_paise + sgst_total_paise + igst_total_paise;
  const grand_total_paise = taxable_total_paise + tax_total_paise;

  return {
    seller_state_code: sellerStateCode.trim().toUpperCase(),
    buyer_state_code: buyerStateCode.trim().toUpperCase(),
    supply_type: supplyType,
    lines,
    taxable_total_paise,
    cgst_total_paise,
    sgst_total_paise,
    igst_total_paise,
    tax_total_paise,
    grand_total_paise,
  };
}
