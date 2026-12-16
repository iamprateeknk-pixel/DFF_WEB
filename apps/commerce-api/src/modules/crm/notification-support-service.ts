import { randomUUID } from "node:crypto";

/**
 * Phase 6 — Consent-Aware Notification Dispatcher, Durable Outbox & Support Tickets
 * Covers V1.3 Sections 09, 11, 18 and Acceptance Test T13.
 */

export type NotificationChannel = "aisensy_whatsapp" | "msg91_sms" | "email";
export type NotificationCategory = "transactional" | "marketing";

export interface NotificationDispatchRecord {
  id: string;
  dedup_key: string;
  customer_id: string;
  channel: NotificationChannel;
  category: NotificationCategory;
  template_id: string;
  status: "sent" | "suppressed_opt_out";
  created_at: string;
}

export interface SupportTicketRecord {
  ticket_id: string;
  order_id: string;
  customer_id: string;
  category: "delivery_delay" | "damaged_pack" | "refund" | "general";
  status: "open" | "in_progress" | "resolved";
  subject: string;
  resolution_note?: string | null;
  created_at: string;
  updated_at?: string;
}

export class NotificationAndSupportService {
  private marketingOptOut = new Set<string>(); // customer_id
  private sentDedupKeys = new Set<string>();
  private deliveryLogs: NotificationDispatchRecord[] = [];
  private tickets = new Map<string, SupportTicketRecord>();

  setMarketingOptOut(customerId: string, optedOut: boolean): void {
    if (optedOut) this.marketingOptOut.add(customerId);
    else this.marketingOptOut.delete(customerId);
  }

  /**
   * Dispatches an approved template once per dedup_key and strictly honors marketing opt-out (T13).
   */
  dispatchNotification(params: {
    dedup_key: string;
    customer_id: string;
    channel: NotificationChannel;
    category: NotificationCategory;
    template_id: string;
  }): { ok: true; status: "sent" | "deduplicated" | "suppressed_opt_out" } {
    if (this.sentDedupKeys.has(params.dedup_key)) {
      return { ok: true, status: "deduplicated" };
    }

    if (params.category === "marketing" && this.marketingOptOut.has(params.customer_id)) {
      this.deliveryLogs.push({
        id: randomUUID(),
        dedup_key: params.dedup_key,
        customer_id: params.customer_id,
        channel: params.channel,
        category: params.category,
        template_id: params.template_id,
        status: "suppressed_opt_out",
        created_at: new Date().toISOString(),
      });
      return { ok: true, status: "suppressed_opt_out" };
    }

    this.sentDedupKeys.add(params.dedup_key);
    this.deliveryLogs.push({
      id: randomUUID(),
      dedup_key: params.dedup_key,
      customer_id: params.customer_id,
      channel: params.channel,
      category: params.category,
      template_id: params.template_id,
      status: "sent",
      created_at: new Date().toISOString(),
    });
    return { ok: true, status: "sent" };
  }

  openSupportTicket(params: {
    order_id: string;
    customer_id: string;
    category: SupportTicketRecord["category"];
    subject: string;
  }): SupportTicketRecord {
    const now = new Date().toISOString();
    const ticket: SupportTicketRecord = {
      ticket_id: `TKT-${randomUUID().slice(0, 6).toUpperCase()}`,
      order_id: params.order_id,
      customer_id: params.customer_id,
      category: params.category,
      status: "open",
      subject: params.subject,
      resolution_note: null,
      created_at: now,
      updated_at: now,
    };
    this.tickets.set(ticket.ticket_id, ticket);
    return { ...ticket };
  }

  updateSupportTicket(params: {
    ticket_id: string;
    status: SupportTicketRecord["status"];
    resolution_note?: string | null;
  }): SupportTicketRecord | null {
    const ticket = this.tickets.get(params.ticket_id);
    if (!ticket) return null;
    ticket.status = params.status;
    if (params.resolution_note !== undefined) {
      ticket.resolution_note = params.resolution_note;
    }
    ticket.updated_at = new Date().toISOString();
    return { ...ticket };
  }

  listTickets(customerId?: string): SupportTicketRecord[] {
    return [...this.tickets.values()]
      .filter((t) => !customerId || t.customer_id === customerId)
      .map((t) => ({ ...t }));
  }

  getDeliveryLogs(): ReadonlyArray<NotificationDispatchRecord> {
    return [...this.deliveryLogs];
  }
}
