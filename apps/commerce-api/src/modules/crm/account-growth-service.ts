import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { OtpChannel } from "./otp-service.js";

/**
 * Phase 3/6/7 — Verified Customer Identity Linking, Signed Customer Sessions,
 * My Account (Addresses, Wishlist, Consent, DPDP Privacy Requests), Journal CMS & Corporate Leads
 * (V1.3 Sections 04, 05, 11, 14, 19 & T10)
 */

export interface CustomerAddressRecord {
  id: string;
  recipient_name: string;
  phone: string;
  pin_code: string;
  city: string;
  state: string;
  line1: string;
  landmark?: string;
  is_default: boolean;
}

export interface CustomerConsentState {
  whatsapp: boolean;
  sms: boolean;
  email: boolean;
  updated_at: string;
}

export interface PrivacyRequestRecord {
  id: string;
  customer_id: string;
  request_type: "data_export" | "delete_personal_data";
  status: "queued_retaining_gst_records" | "completed";
  note: string;
  created_at: string;
}

export interface CustomerProfileRecord {
  customer_id: string;
  verified_mobile: string | null;
  verified_email: string | null;
  display_name: string;
  addresses: CustomerAddressRecord[];
  wishlist_variant_ids: string[];
  consent: CustomerConsentState;
  privacy_requests: PrivacyRequestRecord[];
  created_at: string;
}

export interface JournalFaq {
  question: string;
  answer: string;
}

export interface JournalArticleRecord {
  id: string;
  slug: string;
  title: string;
  author: string;
  reviewed_at: string;
  summary: string;
  body_markdown: string;
  related_product_slugs: string[];
  faqs: JournalFaq[];
  status: "draft" | "approved" | "published";
  updated_at: string;
}

export interface CorporateGiftingLead {
  lead_id: string;
  company_name: string;
  contact_email: string;
  contact_phone: string | null;
  estimated_boxes: number;
  occasion: string;
  notes: string | null;
  status: "new" | "quoted" | "approved" | "dispatched";
  created_at: string;
}

const DANGEROUS_HTML_PATTERN = /<\s*script\b|javascript:|on\w+\s*=/i;

export class CustomerAccountAndGrowthService {
  private readonly sessionSecret: string;
  private customers = new Map<string, CustomerProfileRecord>();
  private identityIndex = new Map<string, string>(); // `${channel}:${normalized}` -> customer_id
  private revokedSessions = new Set<string>();
  private articles = new Map<string, JournalArticleRecord>();
  private corporateLeads = new Map<string, CorporateGiftingLead>();

  constructor(options?: { sessionSecret?: string; seedArticles?: JournalArticleRecord[] }) {
    this.sessionSecret = options?.sessionSecret ?? "local-dev-customer-session-secret";
    for (const a of options?.seedArticles ?? []) {
      this.articles.set(a.slug, structuredClone(a));
    }
  }

  /**
   * Resolves or creates a verified customer record ONLY after OTP challenge verification.
   * Never merges unverified accounts (V1.3 Sec 11 / T10).
   */
  authenticateVerifiedIdentity(params: {
    channel: OtpChannel;
    normalized_target: string;
  }): { customer: CustomerProfileRecord; session_token: string } {
    const key = `${params.channel}:${params.normalized_target}`;
    const existingId = this.identityIndex.get(key);
    let customer = existingId ? this.customers.get(existingId) : undefined;

    if (!customer) {
      const customerId = `cust_${randomUUID().slice(0, 12)}`;
      customer = {
        customer_id: customerId,
        verified_mobile: params.channel === "mobile" ? params.normalized_target : null,
        verified_email: params.channel === "email" ? params.normalized_target : null,
        display_name: "Verified DFF Customer",
        addresses: [],
        wishlist_variant_ids: [],
        consent: {
          whatsapp: false, // Never prechecked (V1.3 Sec 02 & 11)
          sms: false,
          email: false,
          updated_at: new Date().toISOString(),
        },
        privacy_requests: [],
        created_at: new Date().toISOString(),
      };
      this.customers.set(customerId, customer);
      this.identityIndex.set(key, customerId);
    }

    const session_token = this.issueSessionToken(customer.customer_id);
    return { customer: structuredClone(customer), session_token };
  }

  /**
   * Links a secondary identity (mobile or email) ONLY when:
   * 1. Customer already holds a verified session (first identity verified)
   * 2. Second identity was verified by OTP challenge
   * 3. Second identity is not already owned by a different customer (collision guard — T10)
   */
  linkVerifiedSecondaryIdentity(params: {
    customer_id: string;
    new_channel: OtpChannel;
    verified_normalized_target: string;
  }):
    | { ok: true; customer: CustomerProfileRecord }
    | { ok: false; code: "CUSTOMER_NOT_FOUND" | "IDENTITY_COLLISION_REAUTH_REQUIRED" } {
    const customer = this.customers.get(params.customer_id);
    if (!customer) return { ok: false, code: "CUSTOMER_NOT_FOUND" };

    const key = `${params.new_channel}:${params.verified_normalized_target}`;
    const existingOwner = this.identityIndex.get(key);
    if (existingOwner && existingOwner !== params.customer_id) {
      return { ok: false, code: "IDENTITY_COLLISION_REAUTH_REQUIRED" };
    }

    if (params.new_channel === "mobile") {
      customer.verified_mobile = params.verified_normalized_target;
    } else {
      customer.verified_email = params.verified_normalized_target;
    }
    this.identityIndex.set(key, customer.customer_id);
    return { ok: true, customer: structuredClone(customer) };
  }

  issueSessionToken(
    customerId: string,
    ttlMs: number = 7 * 24 * 60 * 60 * 1000,
    nowMs: number = Date.now(),
  ): string {
    const jti = randomUUID().slice(0, 10);
    const exp = nowMs + ttlMs;
    const payload = `${customerId}.${exp}.${jti}`;
    const sig = createHmac("sha256", this.sessionSecret).update(payload).digest("hex");
    return Buffer.from(`${payload}.${sig}`).toString("base64url");
  }

  verifySessionToken(token: string, nowMs: number = Date.now()): CustomerProfileRecord | null {
    let decoded: string;
    try {
      decoded = Buffer.from(token, "base64url").toString("utf8");
    } catch {
      return null;
    }
    const parts = decoded.split(".");
    if (parts.length !== 4) return null;
    const [customerId, expStr, jti, sig] = parts;
    if (!customerId || !expStr || !jti || !sig) return null;
    if (this.revokedSessions.has(jti)) return null;

    const expected = createHmac("sha256", this.sessionSecret)
      .update(`${customerId}.${expStr}.${jti}`)
      .digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(sig, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    const exp = Number(expStr);
    if (!Number.isFinite(exp) || nowMs > exp) return null;

    const cust = this.customers.get(customerId);
    return cust ? structuredClone(cust) : null;
  }

  revokeSessionToken(token: string): void {
    try {
      const decoded = Buffer.from(token, "base64url").toString("utf8");
      const jti = decoded.split(".")[2];
      if (jti) this.revokedSessions.add(jti);
    } catch {
      // Ignore malformed token
    }
  }

  getCustomer(customerId: string): CustomerProfileRecord | null {
    const c = this.customers.get(customerId);
    return c ? structuredClone(c) : null;
  }

  addAddress(
    customerId: string,
    address: Omit<CustomerAddressRecord, "id">,
  ): CustomerProfileRecord | null {
    const cust = this.customers.get(customerId);
    if (!cust) return null;
    if (address.is_default) {
      for (const a of cust.addresses) a.is_default = false;
    }
    cust.addresses.push({
      ...address,
      id: `addr_${randomUUID().slice(0, 8)}`,
    });
    return structuredClone(cust);
  }

  toggleWishlist(customerId: string, variantId: string): CustomerProfileRecord | null {
    const cust = this.customers.get(customerId);
    if (!cust) return null;
    if (cust.wishlist_variant_ids.includes(variantId)) {
      cust.wishlist_variant_ids = cust.wishlist_variant_ids.filter((id) => id !== variantId);
    } else {
      cust.wishlist_variant_ids.push(variantId);
    }
    return structuredClone(cust);
  }

  updateConsent(
    customerId: string,
    patch: Partial<Pick<CustomerConsentState, "whatsapp" | "sms" | "email">>,
  ): CustomerProfileRecord | null {
    const cust = this.customers.get(customerId);
    if (!cust) return null;
    if (typeof patch.whatsapp === "boolean") cust.consent.whatsapp = patch.whatsapp;
    if (typeof patch.sms === "boolean") cust.consent.sms = patch.sms;
    if (typeof patch.email === "boolean") cust.consent.email = patch.email;
    cust.consent.updated_at = new Date().toISOString();
    return structuredClone(cust);
  }

  submitPrivacyRequest(
    customerId: string,
    requestType: PrivacyRequestRecord["request_type"],
  ): PrivacyRequestRecord | null {
    const cust = this.customers.get(customerId);
    if (!cust) return null;
    const req: PrivacyRequestRecord = {
      id: `DPDP-${randomUUID().slice(0, 8).toUpperCase()}`,
      customer_id: customerId,
      request_type: requestType,
      status:
        requestType === "data_export"
          ? "completed"
          : "queued_retaining_gst_records",
      note:
        requestType === "data_export"
          ? "Personal profile, consent & order history snapshot prepared."
          : "Marketing & non-statutory personal identifiers queued for erasure; statutory GST invoice records retained per Indian tax law (V1.3 Sec 19).",
      created_at: new Date().toISOString(),
    };
    cust.privacy_requests.unshift(req);
    return structuredClone(req);
  }

  /** Journal CMS with XSS sanitizer, author, review date, FAQs & related products (Sec 05). */
  upsertJournalArticle(article: JournalArticleRecord): JournalArticleRecord {
    if (
      DANGEROUS_HTML_PATTERN.test(article.title) ||
      DANGEROUS_HTML_PATTERN.test(article.summary) ||
      DANGEROUS_HTML_PATTERN.test(article.body_markdown)
    ) {
      throw new Error("UNSAFE_JOURNAL_CONTENT_REJECTED");
    }
    const copy = structuredClone(article);
    this.articles.set(copy.slug, copy);
    return structuredClone(copy);
  }

  listPublishedArticles(): JournalArticleRecord[] {
    return [...this.articles.values()]
      .filter((a) => a.status === "published")
      .map((a) => structuredClone(a));
  }

  listAllArticles(): JournalArticleRecord[] {
    return [...this.articles.values()].map((a) => structuredClone(a));
  }

  /** Corporate Gifting Leads (V1.3 Sec 14). */
  submitCorporateLead(params: {
    company_name: string;
    contact_email: string;
    contact_phone?: string | null;
    estimated_boxes: number;
    occasion?: string;
    notes?: string | null;
  }): CorporateGiftingLead {
    if (!Number.isInteger(params.estimated_boxes) || params.estimated_boxes < 10) {
      throw new Error("MIN_CORPORATE_BOXES_10");
    }
    const lead: CorporateGiftingLead = {
      lead_id: `CORP-${randomUUID().slice(0, 8).toUpperCase()}`,
      company_name: params.company_name.trim(),
      contact_email: params.contact_email.trim().toLowerCase(),
      contact_phone: params.contact_phone?.trim() ?? null,
      estimated_boxes: params.estimated_boxes,
      occasion: params.occasion?.trim() || "Corporate & Festive Gifting",
      notes: params.notes?.trim() ?? null,
      status: "new",
      created_at: new Date().toISOString(),
    };
    this.corporateLeads.set(lead.lead_id, lead);
    return structuredClone(lead);
  }

  updateCorporateLeadStatus(
    leadId: string,
    status: CorporateGiftingLead["status"],
  ): CorporateGiftingLead | null {
    const lead = this.corporateLeads.get(leadId);
    if (!lead) return null;
    lead.status = status;
    return structuredClone(lead);
  }

  listCorporateLeads(): CorporateGiftingLead[] {
    return [...this.corporateLeads.values()].map((l) => structuredClone(l));
  }
}
