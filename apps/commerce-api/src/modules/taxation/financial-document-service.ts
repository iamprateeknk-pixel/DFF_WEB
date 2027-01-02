import { randomUUID } from "node:crypto";
import {
  buildGstInvoiceSnapshot,
  type GstInvoiceSnapshot,
  type GstLineInput,
} from "./gst-snapshot.js";

/**
 * Phase 5/8 — Immutable GST Invoices, Credit Notes, Quotations, Delivery Challans,
 * COD Remittance States & Gateway Settlement Reconciliation (V1.3 Section 08, T13)
 */

export interface IssuedInvoice {
  readonly id: string;
  readonly invoice_number: string;
  readonly order_id: string;
  readonly fiscal_year: string;
  readonly issued_at: string;
  readonly issued_by?: "website" | "invexa";
  readonly external_number?: string | null;
  readonly external_url?: string | null;
  readonly snapshot: GstInvoiceSnapshot;
}

export interface IssuedCreditNote {
  readonly id: string;
  readonly credit_note_number: string;
  readonly invoice_id: string;
  readonly refund_amount_paise: number;
  readonly reason: string;
  readonly approved_by: string;
  readonly issued_at: string;
  readonly issued_by?: "website" | "invexa";
  readonly external_number?: string | null;
  readonly external_url?: string | null;
}

export interface QuotationLine {
  sku: string;
  description: string;
  quantity: number;
  unit_price_paise: number;
}

export interface QuotationRecord {
  id: string;
  quote_number: string;
  customer_or_company: string;
  contact_email: string;
  revision: number;
  status: "draft" | "approved" | "converted" | "expired";
  total_paise: number;
  valid_until: string;
  lines: QuotationLine[];
  approved_by: string | null;
  converted_order_id: string | null;
  created_at: string;
}

export interface DeliveryChallanRecord {
  readonly id: string;
  readonly challan_number: string;
  readonly movement_type: "branch_transfer" | "corporate_sample" | "split_dispatch";
  readonly origin_location_code: string;
  readonly destination_summary: string;
  readonly gross_weight_g: number;
  readonly items: Array<{ sku: string; quantity: number }>;
  readonly issued_by: string;
  readonly issued_at: string;
}

export interface SettlementRecord {
  readonly id: string;
  readonly settlement_ref: string;
  readonly provider: "razorpay" | "shiprocket_cod";
  readonly order_id: string;
  readonly expected_amount_paise: number;
  readonly settled_amount_paise: number;
  readonly gateway_fee_paise: number;
  readonly bank_utr: string;
  readonly status: "matched" | "mismatch_exception";
  readonly reconciled_at: string;
}

export type CodLifecycleState = "cod_due" | "cod_collected" | "cod_remitted";

function compactFiscalYear(fy: string): string {
  // CGST Rule 46(b) strictly caps GST invoice/credit-note numbers at 16 characters (Guide v3 Page 3)
  const digits = fy.replace(/\D/g, "");
  if (digits.length === 4) return digits;
  if (digits.length === 6) return `${digits.slice(2, 4)}${digits.slice(4, 6)}`;
  if (digits.length === 8) return `${digits.slice(2, 4)}${digits.slice(6, 8)}`;
  return digits.slice(-4) || "2627";
}

export class FinancialDocumentService {
  private invoiceSeq = 0;
  private creditNoteSeq = 0;
  private quoteSeq = 0;
  private challanSeq = 0;
  private invoices = new Map<string, IssuedInvoice>();
  private creditNotesByInvoice = new Map<string, IssuedCreditNote[]>();
  private quotations = new Map<string, QuotationRecord>();
  private challans = new Map<string, DeliveryChallanRecord>();
  private settlements = new Map<string, SettlementRecord>();
  private codStates = new Map<string, CodLifecycleState>();

  issueGstInvoice(params: {
    order_id: string;
    fiscal_year: string;
    seller_state_code: string;
    buyer_state_code: string;
    lines: ReadonlyArray<GstLineInput>;
  }): IssuedInvoice {
    const existingForOrder = [...this.invoices.values()].find((i) => i.order_id === params.order_id);
    if (existingForOrder) {
      return existingForOrder; // Immutable — never overwrite an existing order's GST invoice
    }

    this.invoiceSeq += 1;
    const fyShort = compactFiscalYear(params.fiscal_year);
    const seqPadded = String(this.invoiceSeq).padStart(5, "0");
    const snapshot = buildGstInvoiceSnapshot(
      params.seller_state_code,
      params.buyer_state_code,
      params.lines,
    );

    const invoice: IssuedInvoice = Object.freeze({
      id: randomUUID(),
      invoice_number: `DFF/${fyShort}/${seqPadded}`, // 14 chars <= 16 (CGST Rule 46(b))
      order_id: params.order_id,
      fiscal_year: params.fiscal_year,
      issued_at: new Date().toISOString(),
      issued_by: "website",
      snapshot: Object.freeze(snapshot),
    });

    this.invoices.set(invoice.id, invoice);
    return invoice;
  }

  /**
   * Issues a GST credit note against an existing immutable invoice.
   * Prevents total refunds from ever exceeding the original invoiced amount (T13 / C11).
   */
  issueCreditNote(params: {
    invoice_id: string;
    refund_amount_paise: number;
    reason: string;
    approved_by: string;
  }):
    | { ok: true; credit_note: IssuedCreditNote }
    | { ok: false; code: "INVOICE_NOT_FOUND" | "REFUND_EXCEEDS_INVOICE_TOTAL" | "INVALID_AMOUNT" } {
    if (!Number.isInteger(params.refund_amount_paise) || params.refund_amount_paise <= 0) {
      return { ok: false, code: "INVALID_AMOUNT" };
    }

    const invoice = this.invoices.get(params.invoice_id);
    if (!invoice) return { ok: false, code: "INVOICE_NOT_FOUND" };

    const priorNotes = this.creditNotesByInvoice.get(invoice.id) ?? [];
    const priorRefunded = priorNotes.reduce((sum, cn) => sum + cn.refund_amount_paise, 0);

    if (priorRefunded + params.refund_amount_paise > invoice.snapshot.grand_total_paise) {
      return { ok: false, code: "REFUND_EXCEEDS_INVOICE_TOTAL" };
    }

    this.creditNoteSeq += 1;
    const fyShort = compactFiscalYear(invoice.fiscal_year);
    const seqPadded = String(this.creditNoteSeq).padStart(5, "0");
    const cn: IssuedCreditNote = Object.freeze({
      id: randomUUID(),
      credit_note_number: `DFFC/${fyShort}/${seqPadded}`, // 15 chars <= 16 (CGST Rule 46(b))
      invoice_id: invoice.id,
      refund_amount_paise: params.refund_amount_paise,
      reason: params.reason,
      approved_by: params.approved_by,
      issued_at: new Date().toISOString(),
      issued_by: "website",
    });

    priorNotes.push(cn);
    this.creditNotesByInvoice.set(invoice.id, priorNotes);
    return { ok: true, credit_note: cn };
  }

  getNetReceivablePaise(invoiceId: string): number {
    const inv = this.invoices.get(invoiceId);
    if (!inv) return 0;
    const refunded = (this.creditNotesByInvoice.get(invoiceId) ?? []).reduce(
      (s, cn) => s + cn.refund_amount_paise,
      0,
    );
    return inv.snapshot.grand_total_paise - refunded;
  }

  listInvoices(): IssuedInvoice[] {
    return [...this.invoices.values()];
  }

  getInvoiceByOrderId(orderId: string): IssuedInvoice | null {
    return [...this.invoices.values()].find((i) => i.order_id === orderId) ?? null;
  }

  listCreditNotes(): IssuedCreditNote[] {
    const all: IssuedCreditNote[] = [];
    for (const notes of this.creditNotesByInvoice.values()) {
      all.push(...notes);
    }
    return all;
  }

  /** Corporate / Manual Quotations with revision, approval & conversion (V1.3 Sec 08). */
  createQuotation(params: {
    customer_or_company: string;
    contact_email: string;
    valid_days?: number;
    lines: QuotationLine[];
  }): QuotationRecord {
    this.quoteSeq += 1;
    const total = params.lines.reduce((s, l) => s + l.unit_price_paise * l.quantity, 0);
    const validDays = params.valid_days ?? 14;
    const rec: QuotationRecord = {
      id: randomUUID(),
      quote_number: `DFF/QTN/${String(this.quoteSeq).padStart(4, "0")}`,
      customer_or_company: params.customer_or_company,
      contact_email: params.contact_email,
      revision: 1,
      status: "draft",
      total_paise: total,
      valid_until: new Date(Date.now() + validDays * 86_400_000).toISOString(),
      lines: structuredClone(params.lines),
      approved_by: null,
      converted_order_id: null,
      created_at: new Date().toISOString(),
    };
    this.quotations.set(rec.id, rec);
    return structuredClone(rec);
  }

  approveQuotation(quoteId: string, approvedBy: string): QuotationRecord | null {
    const q = this.quotations.get(quoteId);
    if (!q || q.status === "converted") return null;
    q.status = "approved";
    q.approved_by = approvedBy;
    return structuredClone(q);
  }

  convertQuotation(quoteId: string, orderId: string): QuotationRecord | null {
    const q = this.quotations.get(quoteId);
    if (!q || q.status !== "approved") return null;
    q.status = "converted";
    q.converted_order_id = orderId;
    return structuredClone(q);
  }

  listQuotations(): QuotationRecord[] {
    return [...this.quotations.values()].map((q) => structuredClone(q));
  }

  /** Delivery Challans for non-invoice movement (branch transfer / split dispatch — Sec 08). */
  issueDeliveryChallan(params: {
    movement_type: DeliveryChallanRecord["movement_type"];
    origin_location_code: string;
    destination_summary: string;
    gross_weight_g: number;
    items: Array<{ sku: string; quantity: number }>;
    issued_by: string;
  }): DeliveryChallanRecord {
    this.challanSeq += 1;
    const rec: DeliveryChallanRecord = Object.freeze({
      id: randomUUID(),
      challan_number: `DFF/DC/${String(this.challanSeq).padStart(4, "0")}`,
      movement_type: params.movement_type,
      origin_location_code: params.origin_location_code,
      destination_summary: params.destination_summary,
      gross_weight_g: params.gross_weight_g,
      items: structuredClone(params.items),
      issued_by: params.issued_by,
      issued_at: new Date().toISOString(),
    });
    this.challans.set(rec.id, rec);
    return rec;
  }

  listDeliveryChallans(): DeliveryChallanRecord[] {
    return [...this.challans.values()];
  }

  /** COD due -> collected -> remitted progression (V1.3 Sec 08 & 09). */
  setCodOrderDue(orderId: string): void {
    if (!this.codStates.has(orderId)) {
      this.codStates.set(orderId, "cod_due");
    }
  }

  advanceCodStatus(
    orderId: string,
    target: "cod_collected" | "cod_remitted",
  ): { ok: true; state: CodLifecycleState } | { ok: false; code: "INVALID_COD_TRANSITION" } {
    const current = this.codStates.get(orderId) ?? "cod_due";
    if (target === "cod_collected" && current === "cod_due") {
      this.codStates.set(orderId, "cod_collected");
      return { ok: true, state: "cod_collected" };
    }
    if (target === "cod_remitted" && current === "cod_collected") {
      this.codStates.set(orderId, "cod_remitted");
      return { ok: true, state: "cod_remitted" };
    }
    return { ok: false, code: "INVALID_COD_TRANSITION" };
  }

  listCodLedgers(): Array<{ order_id: string; cod_status: CodLifecycleState }> {
    return [...this.codStates.entries()].map(([order_id, cod_status]) => ({ order_id, cod_status }));
  }

  /** Gateway & COD settlement reconciliation (flags unmatched/overpaid to exception — Sec 08). */
  reconcileSettlement(params: {
    settlement_ref: string;
    provider: "razorpay" | "shiprocket_cod";
    order_id: string;
    expected_amount_paise: number;
    settled_amount_paise: number;
    gateway_fee_paise: number;
    bank_utr: string;
  }): SettlementRecord {
    const netExpected = params.expected_amount_paise - params.gateway_fee_paise;
    const matched = params.settled_amount_paise === netExpected;
    const rec: SettlementRecord = Object.freeze({
      id: randomUUID(),
      settlement_ref: params.settlement_ref,
      provider: params.provider,
      order_id: params.order_id,
      expected_amount_paise: params.expected_amount_paise,
      settled_amount_paise: params.settled_amount_paise,
      gateway_fee_paise: params.gateway_fee_paise,
      bank_utr: params.bank_utr,
      status: matched ? "matched" : "mismatch_exception",
      reconciled_at: new Date().toISOString(),
    });
    this.settlements.set(rec.settlement_ref, rec);
    return rec;
  }

  listSettlements(): SettlementRecord[] {
    return [...this.settlements.values()];
  }
}
