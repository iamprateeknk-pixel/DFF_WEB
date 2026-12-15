import { randomUUID } from "node:crypto";
import {
  buildGstInvoiceSnapshot,
  type GstInvoiceSnapshot,
  type GstLineInput,
} from "./gst-snapshot.js";

/**
 * Phase 5 — Immutable GST Invoices & Credit Note Reconciliation (V1.3 Section 08, T13)
 */

export interface IssuedInvoice {
  readonly id: string;
  readonly invoice_number: string;
  readonly order_id: string;
  readonly fiscal_year: string;
  readonly issued_at: string;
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
}

export class FinancialDocumentService {
  private invoiceSeq = 0;
  private creditNoteSeq = 0;
  private invoices = new Map<string, IssuedInvoice>();
  private creditNotesByInvoice = new Map<string, IssuedCreditNote[]>();

  issueGstInvoice(params: {
    order_id: string;
    fiscal_year: string;
    seller_state_code: string;
    buyer_state_code: string;
    lines: ReadonlyArray<GstLineInput>;
  }): IssuedInvoice {
    this.invoiceSeq += 1;
    const seqPadded = String(this.invoiceSeq).padStart(5, "0");
    const snapshot = buildGstInvoiceSnapshot(
      params.seller_state_code,
      params.buyer_state_code,
      params.lines,
    );

    const invoice: IssuedInvoice = Object.freeze({
      id: randomUUID(),
      invoice_number: `DFF/${params.fiscal_year}/INV/${seqPadded}`,
      order_id: params.order_id,
      fiscal_year: params.fiscal_year,
      issued_at: new Date().toISOString(),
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
    const seqPadded = String(this.creditNoteSeq).padStart(5, "0");
    const cn: IssuedCreditNote = Object.freeze({
      id: randomUUID(),
      credit_note_number: `DFF/${invoice.fiscal_year}/CN/${seqPadded}`,
      invoice_id: invoice.id,
      refund_amount_paise: params.refund_amount_paise,
      reason: params.reason,
      approved_by: params.approved_by,
      issued_at: new Date().toISOString(),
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
}
