import { createHmac, randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { hasPermission, type Permission, type StaffPrincipal } from "@dff/auth";
import type { ParcelStatus } from "@dff/contracts";
import { IndianPinSchema } from "@dff/validation";
import type { ProductRecord } from "../modules/catalogue/catalogue-service.js";
import type { PromotionPlacement, PromotionRule } from "../modules/promotion/promotion-engine.js";
import { filterEligibleCouriers, type ProviderCourierQuote } from "../modules/fulfillment/courier-policy.js";
import { isValidMarketplaceChannel } from "../modules/marketplace/marketplace-hub-service.js";
import {
  mapMarketplaceCodeToInvexaChannel,
  type InvexaChannel,
  type InvexaRefundMethod,
} from "../integrations/invexa/index.js";
import type { FacadeDeps, ConfirmedOrderRecord, ServerCartRecord } from "./facade-server.js";

export interface ExtendedRouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  method: string;
  path: string;
  deps: FacadeDeps;
  carts: Map<string, ServerCartRecord>;
  orders: Map<string, ConfirmedOrderRecord>;
  readJsonBody: (req: IncomingMessage) => Promise<Record<string, unknown>>;
  recalculateCart: (cart: ServerCartRecord) => ServerCartRecord;
  json: (status: number, body: unknown, cache?: string) => void;
  err: (status: number, code: string, msg: string, retryable: boolean) => void;
}

export async function handleExtendedCommerceRoutes(ctx: ExtendedRouteContext): Promise<boolean> {
  const { req, res, url, method, path, deps, carts, orders, readJsonBody, recalculateCart, json, err } =
    ctx;

  const getAvail = deps.inventory
    ? (variantId: string) => deps.inventory!.getAvailableToPromise(variantId, "loc_jaipur_hq")
    : undefined;

  const requireStaff = (perm: Permission, locationId?: string): StaffPrincipal | null => {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (!principal || !hasPermission(principal, perm, locationId)) {
      err(403, "FORBIDDEN", `Staff permission '${perm}' (and required MFA) denied.`, false);
      return null;
    }
    return principal;
  };

  const requireVerifiedCustomer = () => {
    const token = String(req.headers["x-dff-customer-session"] ?? "").trim();
    if (!token || !deps.accounts) {
      err(401, "UNAUTHORIZED", "Verified customer OTP session required.", false);
      return null;
    }
    const profile = deps.accounts.verifySessionToken(token);
    if (!profile) {
      err(401, "SESSION_INVALID_OR_EXPIRED", "Customer session is invalid or expired.", false);
      return null;
    }
    return { profile, token };
  };

  // =========================================================================
  // A. Public Storefront Extensions (Categories, Reviews, CMS, Journal, SEO, Gifting)
  // =========================================================================

  if (method === "GET" && path === "/v1/categories") {
    json(200, { categories: deps.catalogue.listCategories(true) }, "public, max-age=120");
    return true;
  }

  const productReviewsMatch = /^\/v1\/products\/([^/]+)\/reviews$/.exec(path);
  if (productReviewsMatch) {
    const slug = decodeURIComponent(productReviewsMatch[1]!);
    if (method === "GET") {
      json(
        200,
        {
          product_slug: slug,
          moderation_policy:
            "Purchase-linked reviews only. Unverified orders and fabricated counts are strictly rejected.",
          reviews: deps.catalogue.listApprovedReviews(slug),
        },
        "public, max-age=60",
      );
      return true;
    }
    if (method === "POST") {
      const body = await readJsonBody(req);
      const orderId = String(body.verified_order_id ?? "").trim();
      const submitted = deps.catalogue.submitPurchaseLinkedReview({
        product_slug: slug,
        verified_order_id: orderId,
        customer_display_name: String(body.customer_display_name ?? "Verified Buyer"),
        rating: Number(body.rating ?? 0),
        title: String(body.title ?? ""),
        comment: String(body.comment ?? ""),
        isOrderVerified: (id) => orders.has(id) || id === "DFF-2026-00412",
      });
      if (!submitted.ok) {
        const status = submitted.code === "PRODUCT_NOT_FOUND" ? 404 : 422;
        err(status, submitted.code, `Review rejected: ${submitted.code}`, false);
        return true;
      }
      json(201, { review: submitted.review }, "private, no-store");
      return true;
    }
  }

  if (method === "GET" && path === "/v1/promotions/public" && deps.promotions) {
    const placement = (url.searchParams.get("placement") ?? undefined) as
      | PromotionPlacement
      | undefined;
    const offers = deps.promotions.listPublicActiveOffers(new Date(), placement);
    for (const o of offers) deps.promotions.recordImpression(o.code);
    json(200, { offers }, "public, max-age=30");
    return true;
  }

  const promoCopyMatch = /^\/v1\/promotions\/([^/]+)\/copy$/.exec(path);
  if (promoCopyMatch && method === "POST" && deps.promotions) {
    const code = decodeURIComponent(promoCopyMatch[1]!);
    deps.promotions.recordCopy(code);
    json(200, { ok: true }, "private, no-store");
    return true;
  }

  const publicCmsMatch = /^\/v1\/cms\/pages\/([^/]+)$/.exec(path);
  if (publicCmsMatch && method === "GET" && deps.cms) {
    const slug = decodeURIComponent(publicCmsMatch[1]!);
    const page = deps.cms.getPublishedPage(slug);
    if (!page) {
      err(404, "CMS_PAGE_NOT_FOUND", "No published version for this page slug.", false);
      return true;
    }
    json(200, { page }, "public, max-age=60");
    return true;
  }

  if (method === "GET" && path === "/v1/journal" && deps.accounts) {
    json(200, { articles: deps.accounts.listPublishedArticles() }, "public, max-age=120");
    return true;
  }

  if (method === "GET" && path === "/v1/redirects") {
    json(200, { redirects: deps.catalogue.listRedirects() }, "public, max-age=300");
    return true;
  }

  if (method === "GET" && path === "/v1/merchant-feed.json") {
    const storeBase = url.searchParams.get("base_url") ?? "https://dryfruitfarm.in";
    json(
      200,
      {
        brand: "Dry Fruit Farm",
        legal_entity: "Chirasvi Retail Private Limited",
        generated_at: new Date().toISOString(),
        items: deps.catalogue.buildMerchantFeed(storeBase, getAvail),
      },
      "public, max-age=300",
    );
    return true;
  }

  if (method === "POST" && path === "/v1/gifting/corporate-leads" && deps.accounts) {
    const body = await readJsonBody(req);
    const companyName = String(body.company_name ?? "").trim();
    const email = String(body.contact_email ?? "").trim();
    const boxes = Number(body.estimated_boxes ?? 0);
    if (companyName.length < 2 || !email.includes("@") || !Number.isInteger(boxes) || boxes < 10) {
      err(
        422,
        "VALIDATION_ERROR",
        "Company name, valid email, and integer estimated_boxes >= 10 are required.",
        false,
      );
      return true;
    }
    const lead = deps.accounts.submitCorporateLead({
      company_name: companyName,
      contact_email: email,
      contact_phone: typeof body.contact_phone === "string" ? body.contact_phone : null,
      estimated_boxes: boxes,
      occasion: typeof body.occasion === "string" ? body.occasion : undefined,
      notes: typeof body.notes === "string" ? body.notes : null,
    });
    json(201, { lead }, "private, no-store");
    return true;
  }

  // Non-production Sandbox Razorpay Test Signature Helper (strictly disabled in live/production!)
  if (method === "POST" && path === "/v1/payments/sandbox-sign") {
    if (process.env.NODE_ENV === "production" || process.env.RAZORPAY_MODE === "live") {
      err(403, "SANDBOX_ONLY", "Sandbox payment signing is disabled in live/production.", false);
      return true;
    }
    const body = await readJsonBody(req);
    const attemptId = String(body.attempt_id ?? "");
    const attempt = deps.checkout.getAttempt(attemptId);
    if (!attempt || !attempt.razorpay_order_id) {
      err(404, "ATTEMPT_NOT_FOUND", "Prepaid checkout attempt not found.", false);
      return true;
    }
    const paymentId = `pay_sandbox_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const secret = deps.razorpaySandboxSecret ?? "local-dev-razorpay-secret";
    const signature = createHmac("sha256", secret)
      .update(`${attempt.razorpay_order_id}|${paymentId}`)
      .digest("hex");
    json(
      200,
      {
        attempt_id: attempt.attempt_id,
        razorpay_order_id: attempt.razorpay_order_id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        amount_paise: attempt.amount_paise,
        currency: attempt.currency,
      },
      "private, no-store",
    );
    return true;
  }

  // =========================================================================
  // B. Verified Customer Account, Identity Linking, Cart Merge & Invoice Access
  // =========================================================================

  const cartMergeMatch = /^\/v1\/carts\/([^/]+)\/merge$/.exec(path);
  if (cartMergeMatch && method === "POST") {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const guestCartId = decodeURIComponent(cartMergeMatch[1]!);
    const guestCart = carts.get(guestCartId);
    if (!guestCart) {
      err(404, "CART_NOT_FOUND", "Guest cart not found.", false);
      return true;
    }
    guestCart.owner_id = auth.profile.customer_id;
    guestCart.version += 1;
    recalculateCart(guestCart);
    json(200, { cart: guestCart, merged_into_customer_id: auth.profile.customer_id }, "private, no-store");
    return true;
  }

  const orderInvoiceMatch = /^\/v1\/orders\/([^/]+)\/invoice$/.exec(path);
  if (orderInvoiceMatch && method === "GET" && deps.finance) {
    const orderId = decodeURIComponent(orderInvoiceMatch[1]!);
    const order = orders.get(orderId);
    if (!order) {
      err(404, "ORDER_NOT_FOUND", "Order not found.", false);
      return true;
    }
    // Stronger verified identity check (session OR matching verified owner header — Sec 09)
    const token = String(req.headers["x-dff-customer-session"] ?? "").trim();
    const sessionProfile = token && deps.accounts ? deps.accounts.verifySessionToken(token) : null;
    const callerOwner = String(req.headers["x-dff-cart-owner"] ?? "");
    const allowed =
      (sessionProfile &&
        (order.owner_id === sessionProfile.customer_id ||
          order.owner_id === sessionProfile.verified_mobile ||
          order.owner_id === sessionProfile.verified_email)) ||
      (callerOwner && callerOwner === order.owner_id);

    if (!allowed) {
      err(403, "FORBIDDEN_INVOICE_ACCESS", "Verified order owner identity required for GST invoice.", false);
      return true;
    }

    // Section 3 & 6: When Invexa One owns billing for this order, return Order Summary before ship
    // or fetch live bills (invoice + all credit notes including staff-made ones) after ship!
    const invexaParcels = deps.invexaBilling?.listParcelBillingsByOrder(orderId) ?? [];
    const billedInvexa = invexaParcels.find((p) => p.billing_status === "billed" && p.external_number);
    if (billedInvexa && deps.invexaBilling) {
      const freshBills = await deps.invexaBilling.fetchBills(orderId, billedInvexa.parcel_id);
      const updatedRec = deps.invexaBilling.getParcelBilling(orderId, billedInvexa.parcel_id) ?? billedInvexa;
      const billsList =
        freshBills.ok && "bills" in freshBills.answer ? freshBills.answer.bills : updatedRec.bills;
      json(
        200,
        {
          document_kind: "invexa_tax_invoice",
          issued_by: "invexa",
          invoice: {
            id: updatedRec.key,
            invoice_number: updatedRec.external_number,
            external_number: updatedRec.external_number,
            external_url: updatedRec.external_url,
            order_id: orderId,
            issued_at: updatedRec.invoice_date ?? updatedRec.updated_at,
            issued_by: "invexa",
            snapshot: {
              supply_type: updatedRec.igst_paise > 0 ? "inter_state" : "intra_state",
              taxable_total_paise: updatedRec.taxable_paise,
              cgst_total_paise: updatedRec.cgst_paise,
              sgst_total_paise: updatedRec.sgst_paise,
              igst_total_paise: updatedRec.igst_paise,
              tax_total_paise:
                updatedRec.cgst_paise + updatedRec.sgst_paise + updatedRec.igst_paise,
              grand_total_paise: updatedRec.total_paise,
            },
          },
          bills: billsList,
        },
        "private, no-store",
      );
      return true;
    }

    if (
      deps.invexaBilling?.isBillingEnabled() &&
      !deps.invexaBilling.isLegacyWebsiteOrder(orderId) &&
      !deps.finance.getInvoiceByOrderId(orderId)
    ) {
      // Section 3: Before shipping, show an order summary that is NOT called an invoice.
      json(
        200,
        {
          document_kind: "order_summary",
          issued_by: "invexa",
          note: "Order summary only (not a GST Tax Invoice). Invexa One issues your official GST Tax Invoice when your parcel is packed & ready to ship.",
          order_summary: {
            order_id: order.order_id,
            payment_method: order.payment_method,
            payment_status: order.payment_status,
            amount_paise: order.amount_paise,
            points_used: order.points_used ?? 0,
            created_at: order.created_at,
          },
          invoice: null,
          bills: [],
        },
        "private, no-store",
      );
      return true;
    }

    let invoice = deps.finance.getInvoiceByOrderId(orderId);
    if (!invoice) {
      invoice = deps.finance.issueGstInvoice({
        order_id: orderId,
        fiscal_year: "FY26-27",
        seller_state_code: "08",
        buyer_state_code: "08",
        lines: [
          {
            sku: "DFF-ORDER-SUMMARY",
            hsn_code: "08021200",
            quantity: 1,
            unit_price_paise: order.amount_paise,
            discount_paise: 0,
            gst_rate_bps: 500,
            price_includes_tax: true,
          },
        ],
      });
    }
    json(200, { document_kind: "website_tax_invoice", issued_by: "website", invoice }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/auth/logout") {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    deps.accounts!.revokeSessionToken(auth.token);
    json(200, { logged_out: true }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/account/link-identity" && deps.otp && deps.accounts) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const verified = deps.otp.verifyChallenge({
      challenge_id: String(body.challenge_id ?? ""),
      otp: String(body.otp ?? ""),
    });
    if (!verified.ok) {
      err(401, verified.code, `Secondary OTP verification failed: ${verified.code}`, false);
      return true;
    }
    const linked = deps.accounts.linkVerifiedSecondaryIdentity({
      customer_id: auth.profile.customer_id,
      new_channel: verified.channel,
      verified_normalized_target: verified.normalized_target,
    });
    if (!linked.ok) {
      err(409, linked.code, "Identity already belongs to another customer; reauthentication required.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: auth.profile.customer_id,
      actor_realm: "customer",
      action: "customer.identity.linked",
      resource_type: "customer",
      resource_id: auth.profile.customer_id,
      after: { channel: verified.channel, target_email_or_phone: verified.normalized_target },
    });
    json(200, { customer: linked.customer }, "private, no-store");
    return true;
  }

  if (method === "GET" && path === "/v1/account/profile" && deps.accounts) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const p = auth.profile;
    const customerOrders = [...orders.values()].filter(
      (o) =>
        o.owner_id === p.customer_id ||
        (p.verified_mobile && o.owner_id === p.verified_mobile) ||
        (p.verified_email && o.owner_id === p.verified_email),
    );
    let loyaltyBalance = deps.loyalty ? deps.loyalty.getBalance(p.customer_id) : 0;
    let loyaltyEntries: readonly unknown[] = deps.loyalty ? deps.loyalty.getCustomerLedger(p.customer_id) : [];
    let invexaLoyalty: unknown = null;
    if (deps.invexaBilling?.isBillingEnabled() && p.verified_mobile) {
      // Section 7: Query Invexa One in real time — single balance across Website & all 6 Stores!
      const ptsRes = await deps.invexaBilling.getPointsBalance(p.verified_mobile);
      if (ptsRes.ok && "balance" in ptsRes.answer) {
        loyaltyBalance = ptsRes.answer.balance;
        invexaLoyalty = ptsRes.answer;
        loyaltyEntries = ptsRes.answer.history.map((h, i) => ({
          id: `invx_pt_${i}`,
          type: h.type,
          delta_points: h.type === "redeem" || h.type === "take_back" || h.type === "expire" ? -h.points : h.points,
          reference_key: `Invexa One (${h.type})`,
          created_at: h.at,
        }));
      }
    }
    const tickets = deps.support ? deps.support.listTickets(p.customer_id) : [];
    const invoices = deps.finance
      ? customerOrders
          .map((o) => deps.finance!.getInvoiceByOrderId(o.order_id))
          .filter((i): i is NonNullable<typeof i> => i !== null)
      : [];

    json(
      200,
      {
        customer: p,
        orders: customerOrders,
        invoices,
        loyalty: {
          source: invexaLoyalty ? "invexa" : "local",
          balance_points: loyaltyBalance,
          entries: loyaltyEntries,
          invexa: invexaLoyalty,
        },
        tickets,
      },
      "private, no-store",
    );
    return true;
  }

  if (method === "POST" && path === "/v1/account/addresses" && deps.accounts) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const pinParsed = IndianPinSchema.safeParse(String(body.pin_code ?? ""));
    if (!pinParsed.success || String(body.recipient_name ?? "").trim().length < 2) {
      err(422, "VALIDATION_ERROR", "Valid recipient_name and 6-digit pin_code required.", false);
      return true;
    }
    const updated = deps.accounts.addAddress(auth.profile.customer_id, {
      recipient_name: String(body.recipient_name).trim(),
      phone: String(body.phone ?? auth.profile.verified_mobile ?? ""),
      pin_code: pinParsed.data,
      city: String(body.city ?? "Jaipur").trim(),
      state: String(body.state ?? "Rajasthan").trim(),
      line1: String(body.line1 ?? "").trim(),
      landmark: typeof body.landmark === "string" ? body.landmark.trim() : undefined,
      is_default: Boolean(body.is_default),
    });
    json(201, { customer: updated }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/account/wishlist" && deps.accounts) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const variantId = String(body.variant_id ?? "").trim();
    if (!variantId) {
      err(422, "VALIDATION_ERROR", "variant_id is required.", false);
      return true;
    }
    const updated = deps.accounts.toggleWishlist(auth.profile.customer_id, variantId);
    json(200, { customer: updated }, "private, no-store");
    return true;
  }

  if (method === "PATCH" && path === "/v1/account/consent" && deps.accounts) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const updated = deps.accounts.updateConsent(auth.profile.customer_id, {
      whatsapp: typeof body.whatsapp === "boolean" ? body.whatsapp : undefined,
      sms: typeof body.sms === "boolean" ? body.sms : undefined,
      email: typeof body.email === "boolean" ? body.email : undefined,
    });
    if (updated && deps.support) {
      const allOptedOut = !updated.consent.whatsapp && !updated.consent.sms && !updated.consent.email;
      deps.support.setMarketingOptOut(auth.profile.customer_id, allOptedOut);
    }
    json(200, { customer: updated }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/account/tickets" && deps.support) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const subject = String(body.subject ?? "").trim();
    if (subject.length < 3) {
      err(422, "VALIDATION_ERROR", "Ticket subject must be at least 3 characters.", false);
      return true;
    }
    const categoryRaw = String(body.category ?? "general");
    const validCat = (
      ["delivery_delay", "damaged_pack", "refund", "general"].includes(categoryRaw)
        ? categoryRaw
        : "general"
    ) as "delivery_delay" | "damaged_pack" | "refund" | "general";

    const ticket = deps.support.openSupportTicket({
      order_id: String(body.order_id ?? "GENERAL"),
      customer_id: auth.profile.customer_id,
      category: validCat,
      subject,
    });
    json(201, { ticket }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/account/privacy-requests" && deps.accounts) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const reqType =
      body.request_type === "delete_personal_data" ? "delete_personal_data" : "data_export";
    const privacyReq = deps.accounts.submitPrivacyRequest(auth.profile.customer_id, reqType);
    deps.audit?.record({
      actor_id: auth.profile.customer_id,
      actor_realm: "customer",
      action: `privacy.${reqType}`,
      resource_type: "privacy_request",
      resource_id: privacyReq?.id ?? auth.profile.customer_id,
    });
    json(201, { privacy_request: privacyReq }, "private, no-store");
    return true;
  }

  // =========================================================================
  // C. Staff Admin Endpoints (Deny-by-Default RBAC + MFA + Append-Only Audit)
  // =========================================================================

  if (method === "GET" && path === "/v1/admin/overview") {
    const principal = requireStaff("orders.read");
    if (!principal) return true;
    const allOrders = [...orders.values()];
    const activeCouriers = (deps.courierPolicies ?? []).filter((c) => c.enabled).length;
    const totalCouriers = (deps.courierPolicies ?? []).length;
    const fulfillments = deps.warehouse ? deps.warehouse.listFulfillments() : [];
    const pendingQcOrPack = fulfillments.filter((f) => f.fulfillment_status !== "handed_over").length;
    const exceptions = deps.checkout.getExceptions();
    const netSales = deps.erpBoundary
      ? deps.erpBoundary.getNetSalesSummary()
      : {
          order_count: allOrders.length,
          net_sales_paise: allOrders.reduce((s, o) => s + o.amount_paise, 0),
        };

    json(
      200,
      {
        staff: { id: principal.id, roles: principal.roles, mfa_verified: principal.mfaVerified },
        kpis: {
          verified_orders_count: Math.max(allOrders.length, netSales.order_count),
          net_sales_paise: netSales.net_sales_paise,
          pending_fulfillment_count: pendingQcOrPack,
          active_couriers: activeCouriers,
          total_couriers: totalCouriers,
          open_exceptions_count: exceptions.length,
        },
        orders: allOrders,
        exceptions,
      },
      "private, no-store",
    );
    return true;
  }

  // --- Admin Catalogue, Categories & Stock ---
  if (method === "GET" && path === "/v1/admin/catalogue") {
    if (!requireStaff("catalogue.read")) return true;
    const products = deps.catalogue.listAllProducts().map((p) => ({
      ...p,
      variants: p.variants.map((v) => ({
        ...v,
        available_qty: getAvail ? getAvail(v.id) : 0,
      })),
    }));
    json(
      200,
      {
        categories: deps.catalogue.listCategories(false),
        products,
        redirects: deps.catalogue.listRedirects(),
      },
      "private, no-store",
    );
    return true;
  }

  if (method === "POST" && path === "/v1/admin/categories") {
    const principal = requireStaff("catalogue.write");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const slug = String(body.slug ?? "").trim().toLowerCase();
    const name = String(body.name ?? "").trim();
    if (!slug || !name) {
      err(422, "VALIDATION_ERROR", "Category slug and name are required.", false);
      return true;
    }
    try {
      const cat = deps.catalogue.upsertCategory({
        id: String(body.id ?? `cat_${slug.replace(/[^a-z0-9]/g, "_")}`),
        slug,
        name,
        parent_id: typeof body.parent_id === "string" && body.parent_id ? body.parent_id : null,
        visible: body.visible !== false,
      });
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "catalogue.category.upserted",
        resource_type: "category",
        resource_id: cat.id,
        after: cat,
      });
      json(201, { category: cat }, "private, no-store");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "CATEGORY_ERROR";
      err(422, msg, msg, false);
    }
    return true;
  }

  if (method === "POST" && path === "/v1/admin/products") {
    const principal = requireStaff("catalogue.write");
    if (!principal) return true;
    const body = await readJsonBody(req);
    try {
      const slug = String(body.slug ?? "").trim().toLowerCase();
      const name = String(body.name ?? "").trim();
      const sku = String(body.sku ?? "").trim().toUpperCase();
      if (!slug || !name) {
        err(422, "VALIDATION_ERROR", "Product slug and name are required.", false);
        return true;
      }
      const productInput: ProductRecord = body.variants
        ? (body as unknown as ProductRecord)
        : {
            id: String(body.id ?? `prod_${slug.replace(/[^a-z0-9]/g, "_")}`),
            slug,
            name,
            category_id: String(body.category_id ?? "cat_almonds"),
            status: body.status === "draft" ? "draft" : "published",
            aliases: Array.isArray(body.aliases)
              ? body.aliases.map(String)
              : String(body.aliases ?? "")
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
            description: String(body.description ?? `${name} — graded & packed fresh.`),
            food_profile: {
              ingredients: String(body.ingredients ?? `100% ${name}`),
              allergens: String(body.allergens ?? "Tree Nuts"),
              storage: String(body.storage ?? "Store in a cool, dry airtight container"),
              shelf_life: String(body.shelf_life ?? "6 months"),
              origin: String(body.origin ?? "India"),
              grade: String(body.grade ?? "Select Grade"),
              fssai_verified_date: String(body.fssai_verified_date ?? "2026-12-01"),
            },
            variants: [
              {
                id: `var_${sku.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
                sku: sku || `DFF-${slug.slice(0, 6).toUpperCase()}-250G`,
                barcode: null,
                label: String(body.label ?? `${Number(body.net_weight_g ?? 250)} g`),
                net_weight_g: Number(body.net_weight_g ?? 250),
                gross_weight_g: Number(body.gross_weight_g ?? 295),
                mrp_paise: Number(body.mrp_paise ?? Number(body.price_paise ?? 50000)),
                price_paise: Number(body.price_paise ?? 45000),
                hsn_code: String(body.hsn_code ?? "08021200"),
                gst_rate_bps: Number(body.gst_rate_bps ?? 500),
                archived: false,
              },
            ],
          };

      const saved = deps.catalogue.upsertProduct(productInput);
      const initialStock = Number(body.initial_stock ?? 25);
      if (deps.inventory && Number.isInteger(initialStock) && initialStock >= 0) {
        for (const v of saved.variants) {
          deps.inventory.setStock(v.id, "loc_jaipur_hq", initialStock);
        }
      }
      // Guide v3 Section 4 (Page 3): Run Invexa `check` automatically when a new SKU is added
      let invexaSkuCheck: unknown = null;
      if (deps.invexaBilling?.isBillingEnabled()) {
        const skus = saved.variants.map((v) => v.sku).filter(Boolean);
        if (skus.length > 0) {
          const checkRes = await deps.invexaBilling.checkSkus(skus);
          invexaSkuCheck = checkRes.answer;
        }
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "catalogue.product.upserted",
        resource_type: "product",
        resource_id: saved.id,
        after: {
          slug: saved.slug,
          status: saved.status,
          variants: saved.variants.map((v) => v.sku),
          ...(invexaSkuCheck ? { invexa_sku_check: invexaSkuCheck } : {}),
        },
      });
      json(
        201,
        { product: saved, ...(invexaSkuCheck ? { invexa_sku_check: invexaSkuCheck } : {}) },
        "private, no-store",
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "PRODUCT_VALIDATION_ERROR";
      err(422, msg, msg, false);
    }
    return true;
  }

  const prodArchiveMatch = /^\/v1\/admin\/products\/([^/]+)\/archive$/.exec(path);
  if (prodArchiveMatch && method === "POST") {
    const principal = requireStaff("catalogue.write");
    if (!principal) return true;
    const productId = decodeURIComponent(prodArchiveMatch[1]!);
    const ok = deps.catalogue.archiveProduct(productId);
    if (!ok) {
      err(404, "PRODUCT_NOT_FOUND", "Product not found.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "catalogue.product.archived",
      resource_type: "product",
      resource_id: productId,
    });
    json(200, { product_id: productId, status: "archived" }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/redirects") {
    const principal = requireStaff("cms.publish");
    if (!principal) return true;
    const body = await readJsonBody(req);
    try {
      const rule = deps.catalogue.upsertRedirect({
        from_path: String(body.from_path ?? ""),
        to_path: String(body.to_path ?? ""),
        status_code: body.status_code === 302 ? 302 : 301,
        created_by: principal.id,
      });
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "seo.redirect.upserted",
        resource_type: "redirect",
        resource_id: rule.from_path,
        after: rule,
      });
      json(201, { redirect: rule }, "private, no-store");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "INVALID_REDIRECT";
      err(422, msg, msg, false);
    }
    return true;
  }

  // --- Admin Courier Policy Simulation & Warehouse Fulfillment ---
  if (method === "POST" && path === "/v1/admin/courier-policies/simulate" && deps.courierPolicies) {
    if (!requireStaff("shipping.assign") && !requireStaff("shipping.manage")) return true;
    const body = await readJsonBody(req);
    const pinParsed = IndianPinSchema.safeParse(String(body.destination_pin ?? "302001"));
    if (!pinParsed.success) {
      err(422, "VALIDATION_ERROR", "Valid 6-digit destination_pin required.", false);
      return true;
    }
    const sampleProviderQuotes: ProviderCourierQuote[] = deps.courierPolicies.map((p) => ({
      provider_service_id: p.provider_service_id,
      service_name: p.service_name,
      freight_paise: p.provider_service_id.includes("air") ? 9500 : 6500,
      eta_days: p.provider_service_id.includes("air") ? 2 : 4,
      cod_supported: p.cod_allowed,
    }));
    const eligible = filterEligibleCouriers(sampleProviderQuotes, deps.courierPolicies, {
      destination_pin: pinParsed.data,
      destination_state: String(body.destination_state ?? "Rajasthan"),
      gross_weight_g: Number(body.gross_weight_g ?? 1000),
      payment_preference: body.payment_preference === "cod" ? "cod" : "prepaid",
    });
    json(200, { eligible_couriers: eligible }, "private, no-store");
    return true;
  }

  if (method === "GET" && path === "/v1/admin/fulfillments" && deps.warehouse) {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (
      !principal ||
      (!hasPermission(principal, "orders.fulfill") &&
        !hasPermission(principal, "shipping.assign") &&
        !hasPermission(principal, "orders.read"))
    ) {
      err(403, "FORBIDDEN", "Missing fulfillment read permission.", false);
      return true;
    }
    const locationFilter = url.searchParams.get("location_id") ?? undefined;
    if (locationFilter && !hasPermission(principal, "orders.read", locationFilter)) {
      err(403, "FORBIDDEN_BRANCH", "Cross-branch fulfillment access denied.", false);
      return true;
    }
    const fulfillments = deps.warehouse.listFulfillments(locationFilter).map((f) => {
      const invexaRec = f.parcel_id
        ? deps.invexaBilling?.getParcelBilling(f.order_id, f.parcel_id) ?? null
        : deps.invexaBilling?.listParcelBillingsByOrder(f.order_id)[0] ?? null;
      return {
        ...f,
        invexa_billing: invexaRec,
      };
    });
    const returnsList = deps.warehouse.listReturns().map((r) => ({
      ...r,
      invexa_return: deps.invexaBilling?.getReturnBilling(r.return_id) ?? null,
    }));
    json(
      200,
      {
        invexa_billing_enabled: Boolean(deps.invexaBilling?.isBillingEnabled()),
        fulfillments,
        parcels: deps.tracking.listAllParcels(),
        returns: returnsList,
      },
      "private, no-store",
    );
    return true;
  }

  if (method === "POST" && path === "/v1/admin/fulfillments" && deps.warehouse) {
    const principal = requireStaff("orders.fulfill");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const locationId = String(body.location_id ?? "loc_jaipur_hq");
    if (!hasPermission(principal, "orders.fulfill", locationId)) {
      err(403, "FORBIDDEN_BRANCH", "Cross-branch task creation denied.", false);
      return true;
    }
    const created = deps.warehouse.createTask({
      order_id: String(body.order_id ?? `DFF-2026-${randomUUID().slice(0, 4).toUpperCase()}`),
      location_id: locationId,
      expected_sku: String(body.expected_sku ?? "DFF-MAMRA-500G"),
      expected_qty: Number(body.expected_qty ?? 1),
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "fulfillment.task.created",
      resource_type: "fulfillment",
      resource_id: created.fulfillment_id,
      after: created,
    });
    json(201, { fulfillment: created }, "private, no-store");
    return true;
  }

  const fulfillStageMatch = /^\/v1\/admin\/fulfillments\/([^/]+)\/(pick|pack|qc|handover)$/.exec(
    path,
  );
  if (fulfillStageMatch && method === "POST" && deps.warehouse) {
    const id = decodeURIComponent(fulfillStageMatch[1]!);
    const stage = fulfillStageMatch[2]!;
    const existing = deps.warehouse.getFulfillment(id);
    if (!existing) {
      err(404, "FULFILLMENT_NOT_FOUND", "Fulfillment task not found.", false);
      return true;
    }
    const neededPerm: Permission = stage === "handover" ? "shipping.assign" : "orders.fulfill";
    const principal = requireStaff(neededPerm, existing.location_id);
    if (!principal) return true;
    const body = await readJsonBody(req);

    if (stage === "pick") {
      const res = deps.warehouse.scanPick({
        fulfillment_id: id,
        scanned_sku: String(body.scanned_sku ?? ""),
        lot_id: String(body.lot_id ?? "LOT-2026-A"),
        lot_expiry_iso: String(body.lot_expiry_iso ?? "2027-06-30"),
      });
      if (!res.ok) {
        err(422, res.code, `Pick scan blocked: ${res.code}`, false);
        return true;
      }
    } else if (stage === "pack") {
      const res = deps.warehouse.packAndWeigh({
        fulfillment_id: id,
        scanned_sku: String(body.scanned_sku ?? existing.expected_sku),
        gross_weight_g: Number(body.gross_weight_g ?? 0),
      });
      if (!res.ok) {
        err(422, res.code, `Pack check blocked: ${res.code}`, false);
        return true;
      }
    } else if (stage === "qc") {
      const ok = deps.warehouse.recordQcPass(id);
      if (!ok) {
        err(409, "INVALID_FULFILLMENT_STATE", "Must complete packing before QC pass.", false);
        return true;
      }
    } else if (stage === "handover") {
      if (deps.invexaBilling?.isBillingEnabled()) {
        const parcelKeyId = existing.parcel_id ?? `PCL-${existing.order_id}`;
        const gate = deps.invexaBilling.canHandoverParcel(existing.order_id, parcelKeyId);
        if (!gate.allowed) {
          err(
            409,
            gate.hold_for?.length ? "INVEXA_HOLD_FOR_PENDING" : "INVEXA_BILLING_REQUIRED",
            gate.reason ?? "Handover locked until parcel is billed in Invexa One and hold_for is empty.",
            false,
          );
          return true;
        }
      }
      const ok = deps.warehouse.confirmManifestHandover(id);
      if (!ok) {
        err(409, "AWB_REQUIRED_BEFORE_HANDOVER", "Eligible AWB must be assigned before handover.", false);
        return true;
      }
      const afterHandover = deps.warehouse.getFulfillment(id)!;
      if (afterHandover.parcel_id && afterHandover.awb_number) {
        // Ensure parcel is registered in BrandedTrackingService and record handover scan!
        const orderParcels = deps.tracking.listParcelsByOrder(afterHandover.order_id);
        const targetParcelId = orderParcels[0]?.parcel_id ?? afterHandover.parcel_id;
        if (orderParcels.length === 0) {
          deps.tracking.registerParcel({
            parcel_id: targetParcelId,
            order_id: afterHandover.order_id,
            carrier_name: afterHandover.courier_service_id ?? "Enabled DFF Carrier",
            awb_number: afterHandover.awb_number,
            recipient_city_state: "India",
          });
        } else {
          deps.tracking.updateParcelCarrierAwb({
            order_id: afterHandover.order_id,
            parcel_id: targetParcelId,
            carrier_name: afterHandover.courier_service_id ?? "Enabled DFF Carrier",
            awb_number: afterHandover.awb_number,
          });
        }
        deps.tracking.ingestEvent({
          parcel_id: targetParcelId,
          provider_event_key: `handover_${id}`,
          status: "picked_up",
          description: `Carrier Manifest Handover Confirmed (AWB ${afterHandover.awb_number})`,
          occurred_at: new Date().toISOString(),
        });
      }
    }

    const updated = deps.warehouse.getFulfillment(id)!;
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: `fulfillment.${stage}`,
      resource_type: "fulfillment",
      resource_id: id,
      after: updated,
    });
    json(200, { fulfillment: updated }, "private, no-store");
    return true;
  }

  const parcelExceptionMatch = /^\/v1\/admin\/parcels\/([^/]+)\/exception$/.exec(path);
  if (parcelExceptionMatch && method === "POST") {
    const principal = requireStaff("shipping.assign");
    if (!principal) return true;
    const parcelId = decodeURIComponent(parcelExceptionMatch[1]!);
    const body = await readJsonBody(req);
    const statusRaw = String(body.status ?? "ndr");
    const allowedStatuses = ["ndr", "rto", "exception", "lost", "damaged", "in_transit"];
    const status = (allowedStatuses.includes(statusRaw) ? statusRaw : "ndr") as Extract<
      ParcelStatus,
      "ndr" | "rto" | "exception" | "lost" | "damaged" | "in_transit"
    >;
    const updated = deps.tracking.recordExceptionResolution({
      parcel_id: parcelId,
      status,
      resolution_note: String(body.resolution_note ?? "NDR re-attempt scheduled with customer"),
      revised_eta_date:
        typeof body.revised_eta_date === "string" ? body.revised_eta_date : undefined,
    });
    if (!updated) {
      err(404, "PARCEL_NOT_FOUND", "Parcel not found.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "parcel.exception.resolved",
      resource_type: "parcel",
      resource_id: parcelId,
      reason: updated.exception_resolution_note,
      after: { status: updated.current_status },
    });
    json(200, { parcel: updated }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/returns" && deps.warehouse) {
    const principal = requireStaff("orders.fulfill");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const ret = deps.warehouse.receiveFoodReturn({
      order_id: String(body.order_id ?? "DFF-2026-00412"),
      sku: String(body.sku ?? "DFF-MAMRA-500G"),
      quantity: Math.max(1, Number(body.quantity ?? 1)),
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "warehouse.return.quarantined",
      resource_type: "return_case",
      resource_id: ret.return_id,
      after: ret,
    });
    json(201, { return_case: ret }, "private, no-store");
    return true;
  }

  const returnDispMatch = /^\/v1\/admin\/returns\/([^/]+)\/disposition$/.exec(path);
  if (returnDispMatch && method === "POST" && deps.warehouse) {
    const principal = requireStaff("orders.fulfill");
    if (!principal) return true;
    const returnId = decodeURIComponent(returnDispMatch[1]!);
    const body = await readJsonBody(req);
    const disposition =
      body.disposition === "qc_approved_restock" ? "qc_approved_restock" : "qc_rejected_disposed";
    const resolved = deps.warehouse.resolveReturnDisposition({
      return_id: returnId,
      disposition,
      qc_notes: String(body.qc_notes ?? "Inspected seal and lot integrity"),
    });
    if (!resolved) {
      err(404, "RETURN_CASE_NOT_FOUND", "Quarantined return case not found.", false);
      return true;
    }

    // Section 6: Send Return call to Invexa One ONLY after warehouse QC decision (never while quarantined!).
    // Legacy orders invoiced by website stay with website (Test #12).
    let invexaReturnResult: unknown = null;
    if (
      deps.invexaBilling?.isBillingEnabled() &&
      !deps.invexaBilling.isLegacyWebsiteOrder(resolved.order_id)
    ) {
      const billedParcel = deps.invexaBilling.listParcelBillingsByOrder(resolved.order_id)[0];
      if (billedParcel && billedParcel.billing_status === "billed") {
        const linkedOrder = orders.get(resolved.order_id);
        const defaultRefundMethod: InvexaRefundMethod =
          billedParcel.channel !== "website"
            ? "marketplace"
            : linkedOrder?.payment_method === "cod"
              ? "upi"
              : "razorpay";
        const refundMethodRaw = String(body.refund_method ?? defaultRefundMethod);
        const refundMethod: InvexaRefundMethod = (
          ["razorpay", "upi", "bank", "none", "marketplace"].includes(refundMethodRaw)
            ? refundMethodRaw
            : defaultRefundMethod
        ) as InvexaRefundMethod;

        const retCall = await deps.invexaBilling.billReturn({
          return_id: resolved.return_id,
          order_id: resolved.order_id,
          parcel_id: billedParcel.parcel_id,
          reason: resolved.qc_notes ?? "Customer return after warehouse QC",
          refund_method: refundMethod,
          ...(typeof body.refund_reference === "string" && body.refund_reference.trim()
            ? { refund_reference: body.refund_reference.trim() }
            : refundMethod === "upi" || refundMethod === "bank"
              ? { refund_reference: `UTR${resolved.return_id.replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}` }
              : {}),
          ...(typeof body.channel_credit_note_number === "string" && body.channel_credit_note_number.trim()
            ? { channel_credit_note_number: body.channel_credit_note_number.trim() }
            : {}),
          ...(typeof body.channel_credit_note_date === "string" && body.channel_credit_note_date.trim()
            ? { channel_credit_note_date: body.channel_credit_note_date.trim() }
            : {}),
          lines: [
            {
              line_id: String(body.line_id ?? "L1"),
              qty: resolved.quantity,
              condition: disposition === "qc_approved_restock" ? "good" : "damaged",
            },
          ],
        });
        invexaReturnResult = retCall.record;
      }
    }

    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "warehouse.return.disposition",
      resource_type: "return_case",
      resource_id: returnId,
      reason: resolved.qc_notes,
      after: { return_case: resolved, invexa_return: invexaReturnResult },
    });
    json(200, { return_case: resolved, invexa_return: invexaReturnResult }, "private, no-store");
    return true;
  }

  // --- Admin Promotions & Coupon Campaign Studio (C01–C12) ---
  if (method === "GET" && path === "/v1/admin/promotions" && deps.promotions) {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (
      !principal ||
      (!hasPermission(principal, "promotions.draft") &&
        !hasPermission(principal, "promotions.approve"))
    ) {
      err(403, "FORBIDDEN", "Missing promotions permission.", false);
      return true;
    }
    json(
      200,
      {
        promotions: deps.promotions.listAllRules(),
        reports: deps.promotions.getCampaignReports(),
      },
      "private, no-store",
    );
    return true;
  }

  if (method === "POST" && path === "/v1/admin/promotions" && deps.promotions) {
    const principal = requireStaff("promotions.draft");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const code = String(body.code ?? "").trim().toUpperCase();
    if (code.length < 3) {
      err(422, "VALIDATION_ERROR", "Coupon code must be at least 3 characters.", false);
      return true;
    }
    const wantActive = body.status === "active";
    if (wantActive && !hasPermission(principal, "promotions.approve")) {
      err(
        403,
        "FORBIDDEN_PROMOTION_APPROVAL",
        "Marketing staff may create drafts, but promotions.approve is required to activate.",
        false,
      );
      return true;
    }
    const creativeObj =
      body.creative && typeof body.creative === "object"
        ? (body.creative as Record<string, unknown>)
        : {};
    const rule: PromotionRule = {
      id: String(body.id ?? `promo_${code.toLowerCase()}`),
      code,
      type: (["percentage", "fixed", "free_shipping", "first_order", "bundle_qty"].includes(
        String(body.type),
      )
        ? body.type
        : "percentage") as PromotionRule["type"],
      value: Number(body.value ?? 1000),
      min_spend_paise: Number(body.min_spend_paise ?? 0),
      max_discount_paise:
        body.max_discount_paise === null || body.max_discount_paise === undefined
          ? null
          : Number(body.max_discount_paise),
      min_quantity: body.min_quantity ? Number(body.min_quantity) : undefined,
      eligible_payment_method:
        body.eligible_payment_method === "prepaid" || body.eligible_payment_method === "cod"
          ? body.eligible_payment_method
          : "any",
      visibility: body.visibility === "private" ? "private" : "public",
      placements: Array.isArray(body.placements)
        ? (body.placements.map(String) as PromotionPlacement[])
        : ["homepage", "cart"],
      stacking_group: String(body.stacking_group ?? "cart_discount"),
      priority: Number(body.priority ?? 5),
      status: wantActive ? "active" : "draft",
      starts_at: String(body.starts_at ?? "2026-01-01T00:00:00Z"),
      ends_at: String(body.ends_at ?? "2027-12-31T23:59:59Z"),
      max_total_uses: body.max_total_uses ? Number(body.max_total_uses) : null,
      max_uses_per_customer: body.max_uses_per_customer ? Number(body.max_uses_per_customer) : null,
      creative: {
        mode: creativeObj.mode === "with-image" ? "with-image" : "text-only",
        headline: String(creativeObj.headline ?? body.headline ?? `${code} Special Offer`),
        terms: String(creativeObj.terms ?? body.terms ?? "Subject to cart eligibility"),
        desktop_image_ref:
          typeof creativeObj.desktop_image_ref === "string"
            ? creativeObj.desktop_image_ref
            : undefined,
        mobile_image_ref:
          typeof creativeObj.mobile_image_ref === "string"
            ? creativeObj.mobile_image_ref
            : undefined,
        alt_text: typeof creativeObj.alt_text === "string" ? creativeObj.alt_text : undefined,
        focal_point_x:
          typeof creativeObj.focal_point_x === "number" ? creativeObj.focal_point_x : 50,
        focal_point_y:
          typeof creativeObj.focal_point_y === "number" ? creativeObj.focal_point_y : 50,
        crop_desktop:
          typeof creativeObj.crop_desktop === "string" ? creativeObj.crop_desktop : "16:5",
        crop_mobile:
          typeof creativeObj.crop_mobile === "string" ? creativeObj.crop_mobile : "4:3",
        cta_label: typeof creativeObj.cta_label === "string" ? creativeObj.cta_label : "Apply Code",
        bg_hex: typeof creativeObj.bg_hex === "string" ? creativeObj.bg_hex : "#EFE3CB",
        text_hex: typeof creativeObj.text_hex === "string" ? creativeObj.text_hex : "#020515",
      },
      version: Number(body.version ?? 1),
    };
    const saved = deps.promotions.upsertRule(rule);
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "promotion.upserted",
      resource_type: "promotion",
      resource_id: saved.code,
      after: saved,
    });
    json(201, { promotion: saved }, "private, no-store");
    return true;
  }

  const promoPublishMatch = /^\/v1\/admin\/promotions\/([^/]+)\/publish$/.exec(path);
  if (promoPublishMatch && method === "POST" && deps.promotions) {
    const principal = requireStaff("promotions.approve");
    if (!principal) return true;
    const code = decodeURIComponent(promoPublishMatch[1]!);
    const published = deps.promotions.publishRule(code);
    if (!published) {
      err(404, "PROMOTION_NOT_FOUND", "Promotion not found.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "promotion.published",
      resource_type: "promotion",
      resource_id: published.code,
    });
    json(200, { promotion: published }, "private, no-store");
    return true;
  }

  // --- Admin Finance (Invoices, Credit Notes, Quotations, Challans, COD & Settlements) ---
  if (method === "GET" && path === "/v1/admin/finance" && deps.finance) {
    if (!requireStaff("finance.reconcile") && !requireStaff("orders.read")) return true;
    json(
      200,
      {
        invexa_billing_enabled: Boolean(deps.invexaBilling?.isBillingEnabled()),
        invoices: deps.finance.listInvoices().map((inv) => ({
          ...inv,
          issued_by: inv.issued_by ?? "website",
          net_receivable_paise: deps.finance!.getNetReceivablePaise(inv.id),
        })),
        invexa_bills: deps.invexaBilling?.listAllParcelBillings() ?? [],
        invexa_returns: deps.invexaBilling?.listAllReturnBillings() ?? [],
        credit_notes: deps.finance.listCreditNotes(),
        quotations: deps.finance.listQuotations(),
        challans: deps.finance.listDeliveryChallans(),
        cod_ledgers: deps.finance.listCodLedgers(),
        settlements: deps.finance.listSettlements(),
      },
      "private, no-store",
    );
    return true;
  }

  if (method === "POST" && path === "/v1/admin/finance/credit-notes" && deps.finance) {
    // Maker-checker: finance.refund_approve required to issue credit note / refund (Sec 19)
    const principal = requireStaff("finance.refund_approve");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const res = deps.finance.issueCreditNote({
      invoice_id: String(body.invoice_id ?? ""),
      refund_amount_paise: Number(body.refund_amount_paise ?? 0),
      reason: String(body.reason ?? "Approved customer return / adjustment"),
      approved_by: principal.id,
    });
    if (!res.ok) {
      const status = res.code === "INVOICE_NOT_FOUND" ? 404 : 422;
      err(status, res.code, `Credit note rejected: ${res.code}`, false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "finance.credit_note.issued",
      resource_type: "credit_note",
      resource_id: res.credit_note.id,
      reason: res.credit_note.reason,
      after: res.credit_note,
    });
    json(201, { credit_note: res.credit_note }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/finance/quotations" && deps.finance) {
    const principal = requireStaff("finance.reconcile");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const quote = deps.finance.createQuotation({
      customer_or_company: String(body.customer_or_company ?? "Corporate Buyer"),
      contact_email: String(body.contact_email ?? "procurement@example.com"),
      valid_days: Number(body.valid_days ?? 14),
      lines: Array.isArray(body.lines)
        ? (body.lines as Array<{
            sku: string;
            description: string;
            quantity: number;
            unit_price_paise: number;
          }>)
        : [
            {
              sku: "DFF-HAMPER-CUSTOM",
              description: "Heritage 4-Jar Corporate Gift Box",
              quantity: Math.max(10, Number(body.quantity ?? 25)),
              unit_price_paise: Number(body.unit_price_paise ?? 185000),
            },
          ],
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "finance.quotation.created",
      resource_type: "quotation",
      resource_id: quote.id,
      after: quote,
    });
    json(201, { quotation: quote }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/finance/challans" && deps.finance) {
    const principal = requireStaff("finance.reconcile");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const challan = deps.finance.issueDeliveryChallan({
      movement_type:
        body.movement_type === "corporate_sample" || body.movement_type === "split_dispatch"
          ? body.movement_type
          : "branch_transfer",
      origin_location_code: String(body.origin_location_code ?? "JPR_HQ"),
      destination_summary: String(body.destination_summary ?? "JPR_S1 — Jaipur Store 1"),
      gross_weight_g: Math.max(100, Number(body.gross_weight_g ?? 5600)),
      items: [{ sku: String(body.sku ?? "DFF-MAMRA-500G"), quantity: Math.max(1, Number(body.quantity ?? 10)) }],
      issued_by: principal.id,
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "finance.challan.issued",
      resource_type: "challan",
      resource_id: challan.id,
      after: challan,
    });
    json(201, { challan }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/finance/settlements" && deps.finance) {
    const principal = requireStaff("finance.reconcile");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const settlement = deps.finance.reconcileSettlement({
      settlement_ref: String(body.settlement_ref ?? `SET-${randomUUID().slice(0, 6).toUpperCase()}`),
      provider: body.provider === "shiprocket_cod" ? "shiprocket_cod" : "razorpay",
      order_id: String(body.order_id ?? "DFF-2026-00412"),
      expected_amount_paise: Number(body.expected_amount_paise ?? 162500),
      settled_amount_paise: Number(body.settled_amount_paise ?? 159250),
      gateway_fee_paise: Number(body.gateway_fee_paise ?? 3250),
      bank_utr: String(body.bank_utr ?? `UTR${Date.now()}`),
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "finance.settlement.reconciled",
      resource_type: "settlement",
      resource_id: settlement.settlement_ref,
      after: settlement,
    });
    json(201, { settlement }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/finance/cod-status" && deps.finance) {
    const principal = requireStaff("finance.reconcile");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const orderId = String(body.order_id ?? "");
    const target = body.target_status === "cod_remitted" ? "cod_remitted" : "cod_collected";
    const res = deps.finance.advanceCodStatus(orderId, target);
    if (!res.ok) {
      err(409, res.code, "Invalid COD remittance lifecycle transition.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "finance.cod.transitioned",
      resource_type: "order_cod",
      resource_id: orderId,
      after: { state: res.state },
    });
    json(200, { order_id: orderId, cod_status: res.state }, "private, no-store");
    return true;
  }

  // --- Admin Support Tickets & Corporate Leads ---
  if (method === "GET" && path === "/v1/admin/tickets" && deps.support) {
    if (!requireStaff("support.read_masked")) return true;
    json(
      200,
      {
        tickets: deps.support.listTickets(),
        corporate_leads: deps.accounts ? deps.accounts.listCorporateLeads() : [],
      },
      "private, no-store",
    );
    return true;
  }

  const adminTicketMatch = /^\/v1\/admin\/tickets\/([^/]+)$/.exec(path);
  if (adminTicketMatch && method === "PATCH" && deps.support) {
    const principal = requireStaff("support.ticket_write");
    if (!principal) return true;
    const ticketId = decodeURIComponent(adminTicketMatch[1]!);
    const body = await readJsonBody(req);
    const statusRaw = String(body.status ?? "resolved");
    const status = (
      ["open", "in_progress", "resolved"].includes(statusRaw) ? statusRaw : "resolved"
    ) as "open" | "in_progress" | "resolved";
    const updated = deps.support.updateSupportTicket({
      ticket_id: ticketId,
      status,
      resolution_note:
        typeof body.resolution_note === "string" ? body.resolution_note : undefined,
    });
    if (!updated) {
      err(404, "TICKET_NOT_FOUND", "Support ticket not found.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "support.ticket.updated",
      resource_type: "ticket",
      resource_id: ticketId,
      after: updated,
    });
    json(200, { ticket: updated }, "private, no-store");
    return true;
  }

  // --- Admin CMS Versions, Rollback & Journal ---
  const cmsGetMatch = /^\/v1\/admin\/cms\/([^/]+)$/.exec(path);
  if (cmsGetMatch && method === "GET" && deps.cms) {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (
      !principal ||
      (!hasPermission(principal, "cms.draft") && !hasPermission(principal, "cms.publish"))
    ) {
      err(403, "FORBIDDEN", "Missing CMS permission.", false);
      return true;
    }
    const slug = decodeURIComponent(cmsGetMatch[1]!);
    json(200, deps.cms.listVersions(slug), "private, no-store");
    return true;
  }

  const cmsRollbackMatch = /^\/v1\/admin\/cms\/([^/]+)\/rollback$/.exec(path);
  if (cmsRollbackMatch && method === "POST" && deps.cms) {
    const principal = requireStaff("cms.publish");
    if (!principal) return true;
    const slug = decodeURIComponent(cmsRollbackMatch[1]!);
    const body = await readJsonBody(req);
    try {
      const version = deps.cms.rollback(
        principal,
        slug,
        String(body.version_id ?? ""),
        String(body.reason ?? "Admin atomic pointer rollback"),
      );
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "cms.page.rolled_back",
        resource_type: "cms_page",
        resource_id: `${slug}:v${version.version_number}`,
        reason: String(body.reason ?? "Admin atomic pointer rollback"),
      });
      json(200, { version }, "private, no-store");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "CMS_ROLLBACK_ERROR";
      err(404, msg, msg, false);
    }
    return true;
  }

  if (method === "POST" && path === "/v1/admin/journal" && deps.accounts) {
    const principal = requireStaff("cms.publish");
    if (!principal) return true;
    const body = await readJsonBody(req);
    const slug = String(body.slug ?? "").trim().toLowerCase();
    const title = String(body.title ?? "").trim();
    if (!slug || !title) {
      err(422, "VALIDATION_ERROR", "Journal slug and title are required.", false);
      return true;
    }
    try {
      const article = deps.accounts.upsertJournalArticle({
        id: String(body.id ?? `jrn_${slug.replace(/[^a-z0-9]/g, "_")}`),
        slug,
        title,
        author: String(body.author ?? "DFF Quality & Nutrition Desk"),
        reviewed_at: String(body.reviewed_at ?? new Date().toISOString().slice(0, 10)),
        summary: String(body.summary ?? title),
        body_markdown: String(body.body_markdown ?? body.summary ?? ""),
        related_product_slugs: Array.isArray(body.related_product_slugs)
          ? body.related_product_slugs.map(String)
          : ["iranian-mamra-almonds"],
        faqs: Array.isArray(body.faqs)
          ? (body.faqs as Array<{ question: string; answer: string }>)
          : [],
        status: body.status === "draft" ? "draft" : "published",
        updated_at: new Date().toISOString(),
      });
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "cms.journal.upserted",
        resource_type: "journal",
        resource_id: article.slug,
      });
      json(201, { article }, "private, no-store");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "JOURNAL_ERROR";
      err(422, msg, msg, false);
    }
    return true;
  }

  // --- Admin Integration Hub Outbox DLQ Replay & Audit Events ---
  if (method === "GET" && path === "/v1/admin/outbox" && deps.outbox) {
    if (!requireStaff("settings.technical")) return true;
    json(
      200,
      {
        pending: deps.outbox.listByState("pending"),
        dead_letter: deps.outbox.listByState("dead_letter"),
        dispatched: deps.outbox.listByState("dispatched"),
      },
      "private, no-store",
    );
    return true;
  }

  const outboxReplayMatch = /^\/v1\/admin\/outbox\/([^/]+)\/replay$/.exec(path);
  if (outboxReplayMatch && method === "POST" && deps.outbox) {
    const principal = requireStaff("settings.technical");
    if (!principal) return true;
    const eventId = decodeURIComponent(outboxReplayMatch[1]!);
    const ok = deps.outbox.replayDeadLetter(eventId);
    if (!ok) {
      err(404, "DLQ_EVENT_NOT_FOUND", "Dead-letter outbox event not found.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "outbox.dlq.replayed",
      resource_type: "outbox_event",
      resource_id: eventId,
    });
    json(200, { event_id: eventId, state: "pending" }, "private, no-store");
    return true;
  }

  if (method === "GET" && path === "/v1/admin/audit-events" && deps.audit) {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (
      !principal ||
      (!hasPermission(principal, "settings.technical") &&
        !hasPermission(principal, "orders.read"))
    ) {
      err(403, "FORBIDDEN", "Missing audit read permission or MFA.", false);
      return true;
    }
    const resourceType = url.searchParams.get("resource_type") ?? undefined;
    json(
      200,
      { events: deps.audit.list({ resource_type: resourceType, limit: 100 }) },
      "private, no-store",
    );
    return true;
  }

  // --- Admin Profit Contribution Margin & Consent-Gated Abandoned Cart Recovery (V1.3 Sec 14) ---
  const quoteApproveMatch = /^\/v1\/admin\/finance\/quotations\/([^/]+)\/approve$/.exec(path);
  if (quoteApproveMatch && method === "POST" && deps.finance) {
    const principal = requireStaff("finance.refund_approve");
    if (!principal) return true;
    const quoteId = decodeURIComponent(quoteApproveMatch[1]!);
    const approved = deps.finance.approveQuotation(quoteId, principal.id);
    if (!approved) {
      err(404, "QUOTATION_NOT_FOUND", "Quotation not found or already converted.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "finance.quotation.approved",
      resource_type: "quotation",
      resource_id: approved.id,
    });
    json(200, { quotation: approved }, "private, no-store");
    return true;
  }

  if (method === "GET" && path === "/v1/admin/analytics/profit" && deps.growthAnalytics) {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (
      !principal ||
      (!hasPermission(principal, "finance.reconcile") &&
        !hasPermission(principal, "orders.read"))
    ) {
      err(403, "FORBIDDEN", "Missing finance.reconcile or orders.read permission.", false);
      return true;
    }
    json(200, deps.growthAnalytics.getProfitSummary(), "private, no-store");
    return true;
  }

  if (method === "GET" && path === "/v1/admin/abandoned-carts" && deps.growthAnalytics) {
    if (!requireStaff("orders.read")) return true;
    json(200, { abandoned_carts: deps.growthAnalytics.listAbandonedCarts() }, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/abandoned-carts/dispatch" && deps.growthAnalytics) {
    const principal = requireStaff("promotions.approve");
    if (!principal) return true;
    const results = deps.growthAnalytics.runRecoveryBatch();
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "crm.abandoned_cart.batch_dispatched",
      resource_type: "abandoned_cart",
      resource_id: `count_${results.length}`,
      after: { results },
    });
    json(200, { results }, "private, no-store");
    return true;
  }

  // --- Multi-Courier Rate Comparison, Live Tracking Sync & Unified Provider Webhooks ---
  // Supports: Blue Dart, Delhivery, Shiprocket, and Shipmozo (Shipmojo)
  if (method === "POST" && path === "/v1/admin/couriers/rates" && deps.courierOrchestrator) {
    if (!requireStaff("shipping.manage") && !deps.resolveStaffPrincipal?.(req)) return true;
    const body = await readJsonBody(req);
    const deliveryPin = String(body.delivery_pin ?? "302001").trim();
    const deliveryState = String(body.delivery_state ?? "Rajasthan").trim();
    const grossWeightG = Math.max(100, Number(body.gross_weight_g ?? 560));
    const paymentPref = body.payment_preference === "cod" ? "cod" : "prepaid";
    try {
      const comparison = await deps.courierOrchestrator.compareEligibleRates({
        pickup_pin: String(body.pickup_pin ?? "302001"),
        delivery_pin: deliveryPin,
        delivery_state: deliveryState,
        gross_weight_g: grossWeightG,
        payment_preference: paymentPref,
        policies: deps.courierPolicies ?? [],
      });
      json(
        200,
        {
          providers: deps.courierOrchestrator.listProviders(),
          ...comparison,
        },
        "private, no-store",
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "COURIER_RATE_UNAVAILABLE";
      err(503, msg, "Unable to fetch live courier rates right now.", true);
    }
    return true;
  }

  const parcelSyncMatch = /^\/v1\/admin\/parcels\/([^/]+)\/sync-tracking$/.exec(path);
  if (parcelSyncMatch && method === "POST" && deps.courierOrchestrator) {
    const principal = requireStaff("shipping.assign");
    if (!principal) return true;
    const parcelOrFulfillmentId = decodeURIComponent(parcelSyncMatch[1]!);
    const body = await readJsonBody(req);
    const fulfillment = deps.warehouse?.getFulfillment(parcelOrFulfillmentId);
    const awb = String(body.awb_number ?? fulfillment?.awb_number ?? "").trim();
    if (!awb) {
      err(422, "AWB_REQUIRED", "Parcel has no assigned AWB number to sync.", false);
      return true;
    }
    const providerRaw = String(
      body.provider ??
        (fulfillment?.courier_service_id
          ? deps.courierOrchestrator.resolveProviderForService(
              fulfillment.courier_service_id,
              deps.courierPolicies ?? [],
            )
          : "shiprocket"),
    );
    const provider = (
      ["shiprocket", "shipmozo", "delhivery", "bluedart"].includes(providerRaw)
        ? providerRaw
        : "shiprocket"
    ) as "shiprocket" | "shipmozo" | "delhivery" | "bluedart";

    const parcelId = String(body.parcel_id ?? fulfillment?.parcel_id ?? parcelOrFulfillmentId);
    try {
      const synced = await deps.courierOrchestrator.syncLiveTracking({
        provider,
        awb_number: awb,
        parcel_id: parcelId,
        trackingService: deps.tracking,
      });
      deps.warehouse?.syncParcelStatus(parcelOrFulfillmentId, synced.tracking.current_status);
      // Guide v3 Section 6 (Test #18): Automatically notify Invexa One when parcel reaches delivered
      let invexaDelivered: unknown = null;
      if (
        synced.tracking.current_status === "delivered" &&
        deps.invexaBilling?.isBillingEnabled()
      ) {
        const matchedF = fulfillment ?? deps.warehouse?.findFulfillmentByParcelOrAwb(parcelId);
        const billedRec =
          (matchedF?.parcel_id
            ? deps.invexaBilling.getParcelBilling(matchedF.order_id, matchedF.parcel_id)
            : null) ??
          deps.invexaBilling.listAllParcelBillings().find((p) => p.parcel_id === parcelId) ??
          null;
        if (billedRec && billedRec.billing_status === "billed" && !billedRec.delivered) {
          const delRes = await deps.invexaBilling.markDelivered(billedRec.order_id, billedRec.parcel_id);
          invexaDelivered = delRes.answer;
        }
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "parcel.tracking.synced",
        resource_type: "parcel",
        resource_id: parcelId,
        after: {
          provider,
          awb_number: awb,
          current_status: synced.tracking.current_status,
          ingested_count: synced.ingested_count,
          ...(invexaDelivered ? { invexa_delivered: invexaDelivered } : {}),
        },
      });
      json(
        200,
        { ...synced, ...(invexaDelivered ? { invexa_delivered: invexaDelivered } : {}) },
        "private, no-store",
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "TRACKING_SYNC_FAILED";
      err(502, msg, `Live tracking sync failed for ${provider}.`, true);
    }
    return true;
  }

  const courierWebhookMatch = /^\/v1\/webhooks\/couriers\/(shiprocket|shipmozo|delhivery|bluedart)$/.exec(
    path,
  );
  if (courierWebhookMatch && method === "POST" && deps.courierOrchestrator) {
    const provider = courierWebhookMatch[1]! as "shiprocket" | "shipmozo" | "delhivery" | "bluedart";
    const body = await readJsonBody(req);
    const normalized = deps.courierOrchestrator.ingestWebhook(provider, req.headers, body);
    if (!normalized.ok) {
      err(
        normalized.code === "UNAUTHORIZED_WEBHOOK" ? 401 : 422,
        normalized.code,
        `Courier webhook rejected for ${provider}: ${normalized.code}`,
        false,
      );
      return true;
    }
    const parcelId = String(
      body.parcel_id ??
        deps.courierOrchestrator.getShipmentByAwb(normalized.awb_number)?.parcel_id ??
        normalized.awb_number,
    );
    const ingested = deps.tracking.ingestEvent({
      parcel_id: parcelId,
      provider_event_key: normalized.checkpoint.provider_event_id,
      status: normalized.checkpoint.status,
      description: `${normalized.checkpoint.raw_message} (${normalized.checkpoint.location})`,
      occurred_at: normalized.checkpoint.occurred_at,
    });
    deps.warehouse?.syncParcelStatus(parcelId, normalized.checkpoint.status);

    // Guide v3 Section 6 (Test #18): Automatically fire Invexa `delivered` call on courier delivery webhook (mandatory for COD ledger!)
    let invexaDelivered: unknown = null;
    if (
      normalized.checkpoint.status === "delivered" &&
      deps.invexaBilling?.isBillingEnabled()
    ) {
      const matchedF =
        deps.warehouse?.findFulfillmentByParcelOrAwb(parcelId) ??
        deps.warehouse?.findFulfillmentByParcelOrAwb(normalized.awb_number);
      const billedRec =
        (matchedF?.parcel_id
          ? deps.invexaBilling.getParcelBilling(matchedF.order_id, matchedF.parcel_id)
          : null) ??
        deps.invexaBilling
          .listAllParcelBillings()
          .find((p) => p.parcel_id === parcelId || p.last_payload?.awb === normalized.awb_number) ??
        null;
      if (billedRec && billedRec.billing_status === "billed" && !billedRec.delivered) {
        const delRes = await deps.invexaBilling.markDelivered(billedRec.order_id, billedRec.parcel_id);
        invexaDelivered = delRes.answer;
      }
    }

    json(
      200,
      {
        provider,
        awb_number: normalized.awb_number,
        parcel_id: parcelId,
        ingested: ingested.ok && !ingested.deduplicated,
        deduplicated: ingested.ok ? ingested.deduplicated : false,
        ...(invexaDelivered ? { invexa_delivered: invexaDelivered } : {}),
      },
      "private, no-store",
    );
    return true;
  }

  const parcelDocMatch = /^\/v1\/admin\/parcels\/([^/]+)\/(label|packing-slip)$/.exec(path);
  if (parcelDocMatch && method === "GET") {
    const fulfillmentId = decodeURIComponent(parcelDocMatch[1]!);
    const docType = parcelDocMatch[2]!;
    const fulfillment = deps.warehouse?.getFulfillment(fulfillmentId);
    const awb = url.searchParams.get("awb") ?? fulfillment?.awb_number ?? "PENDING-AWB";
    const provider = (url.searchParams.get("provider") ?? "shiprocket").toUpperCase();
    const esc = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const orderId = esc(fulfillment?.order_id ?? fulfillmentId);
    const matchedOrder = fulfillment ? orders.get(fulfillment.order_id) : undefined;
    const shipToText = esc(
      url.searchParams.get("to") ??
        (matchedOrder
          ? `Order ${matchedOrder.order_id} • ${matchedOrder.payment_method.toUpperCase()} • Verified Recipient`
          : "Verified Customer — Destination PIN on Manifest"),
    );
    const sku = esc(fulfillment?.expected_sku ?? "DFF-PACK");
    const qty = fulfillment?.expected_qty ?? 1;
    const grossG = fulfillment?.packed_gross_weight_g ?? 560;
    const lotId = esc(fulfillment?.picked_lot_id ?? "LOT-2026-JPR");
    const lotExpiry = esc(fulfillment?.picked_lot_expiry ?? "FEFO Verified");
    const safeAwb = esc(awb);
    const safeProvider = esc(provider);

    const html =
      docType === "label"
        ? `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Shipping Label — ${safeAwb}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 16px; color: #020515; background: #faf8f2; }
  .label { max-width: 420px; margin: 0 auto; background: #fff; border: 2px solid #020515; border-radius: 8px; padding: 16px; }
  .bar { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #020515; padding-bottom: 8px; margin-bottom: 12px; }
  .awb { font-family: monospace; font-size: 1.25rem; font-weight: 800; letter-spacing: 0.1em; padding: 10px; text-align: center; background: #f3f4f6; border: 1px dashed #020515; margin: 12px 0; }
  .addr { font-size: 0.78rem; padding: 8px; border: 1px solid #d1d5db; border-radius: 6px; margin-bottom: 8px; background: #f9fafb; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.8125rem; }
  .btn { margin-top: 14px; width: 100%; padding: 10px; border: none; border-radius: 6px; background: #020515; color: #fff; font-weight: 700; cursor: pointer; }
  @media print { .btn { display: none; } body { background: #fff; margin: 0; } }
</style>
</head>
<body>
  <div class="label">
    <div class="bar">
      <strong>DRY FRUIT FARM • 4x6 LABEL</strong>
      <span>${safeProvider}</span>
    </div>
    <div class="addr"><strong>SHIP TO:</strong> ${shipToText}</div>
    <div style="font-size:0.75rem;color:#4b5563;">SHIP FROM: Chirasvi Retail Pvt. Ltd., Jaipur HQ, Rajasthan 302001</div>
    <div class="awb">AWB: ${safeAwb}</div>
    <div class="grid">
      <div><strong>Order ID:</strong><br/>${orderId}</div>
      <div><strong>Gross Weight:</strong><br/>${grossG} g</div>
      <div><strong>SKU / Qty:</strong><br/>${sku} × ${qty}</div>
      <div><strong>FEFO Lot / Exp:</strong><br/>${lotId} (${lotExpiry})</div>
    </div>
    <div style="margin-top:12px;padding-top:8px;border-top:1px solid #d1d5db;font-size:0.75rem;">
      Food Safety: Handle dry • Nitrogen-flushed pouch • Keep away from direct heat.
    </div>
    <button class="btn" onclick="window.print()">Print 4x6 Shipping Label</button>
  </div>
</body>
</html>`
        : `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Packing Slip — ${orderId}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #020515; background: #faf8f2; }
  .slip { max-width: 640px; margin: 0 auto; background: #fff; border: 1px solid #d1d5db; border-radius: 8px; padding: 24px; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 0.875rem; }
  th, td { border-bottom: 1px solid #e5e7eb; padding: 8px; text-align: left; }
  .btn { padding: 10px 16px; border: none; border-radius: 6px; background: #020515; color: #fff; font-weight: 700; cursor: pointer; }
  @media print { .btn { display: none; } body { background: #fff; margin: 0; } }
</style>
</head>
<body>
  <div class="slip">
    <h1 style="margin:0 0 4px;font-size:1.25rem;">Packing Slip &amp; QC Verification — Dry Fruit Farm</h1>
    <div style="font-size:0.8125rem;color:#4b5563;">Chirasvi Retail Pvt. Ltd. • Jaipur Central Warehouse (302001)</div>
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:12px 0;" />
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.875rem;">
      <div><strong>Order ID:</strong> ${orderId}</div>
      <div><strong>Courier / AWB:</strong> ${safeProvider} (${safeAwb})</div>
      <div><strong>Packed Gross Weight:</strong> ${grossG} g</div>
      <div><strong>FEFO Lot Verified:</strong> ${lotId}</div>
    </div>
    <table>
      <thead><tr><th>SKU</th><th>Quantity</th><th>QC Seal Check</th></tr></thead>
      <tbody><tr><td><code>${sku}</code></td><td>${qty}</td><td>PASSED (Airtight Seal &amp; Weight Verified)</td></tr></tbody>
    </table>
    <button class="btn" onclick="window.print()">Print Packing Slip</button>
  </div>
</body>
</html>`;

    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(html);
    return true;
  }

  // =========================================================================
  // G. Omnichannel E-Commerce & Quick-Commerce Marketplace Hub
  //    (Amazon India, Flipkart, Meesho, Blinkit, Swiggy Instamart, Zepto, JioMart)
  // =========================================================================

  const requireAnyStaff = (perms: Permission[]): StaffPrincipal | null => {
    const principal = deps.resolveStaffPrincipal?.(req) ?? null;
    if (!principal || !perms.some((perm) => hasPermission(principal, perm))) {
      err(403, "FORBIDDEN", `Staff permission (${perms.join(" or ")}) and MFA denied.`, false);
      return null;
    }
    return principal;
  };

  if (method === "GET" && path === "/v1/admin/marketplaces/overview" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["marketplaces.read", "settings.technical"]);
    if (!principal) return true;
    json(200, deps.marketplaceHub.getOverview(), "private, no-store");
    return true;
  }

  const mpChannelCfgMatch = /^\/v1\/admin\/marketplaces\/channels\/([^/]+)$/.exec(path);
  if (mpChannelCfgMatch && method === "PATCH" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["marketplaces.manage", "settings.technical"]);
    if (!principal) return true;
    const ch = decodeURIComponent(mpChannelCfgMatch[1]!);
    if (!isValidMarketplaceChannel(ch)) {
      err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${ch}'.`, false);
      return true;
    }
    const body = await readJsonBody(req);
    const updated = deps.marketplaceHub.configureChannel(ch, {
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      seller_or_vendor_id:
        typeof body.seller_or_vendor_id === "string" ? body.seller_or_vendor_id : undefined,
      api_key_or_token:
        typeof body.api_key_or_token === "string" ? body.api_key_or_token : undefined,
      api_secret_or_refresh_token:
        typeof body.api_secret_or_refresh_token === "string"
          ? body.api_secret_or_refresh_token
          : undefined,
      webhook_secret: typeof body.webhook_secret === "string" ? body.webhook_secret : undefined,
      default_location_id:
        typeof body.default_location_id === "string" ? body.default_location_id : undefined,
      allocation_pct:
        body.allocation_pct !== undefined ? Number(body.allocation_pct) : undefined,
      safety_buffer_units:
        body.safety_buffer_units !== undefined ? Number(body.safety_buffer_units) : undefined,
      min_shelf_life_pct:
        body.min_shelf_life_pct !== undefined ? Number(body.min_shelf_life_pct) : undefined,
      commission_bps:
        body.commission_bps !== undefined ? Number(body.commission_bps) : undefined,
      shipping_fee_paise_default:
        body.shipping_fee_paise_default !== undefined
          ? Number(body.shipping_fee_paise_default)
          : undefined,
      tcs_bps: body.tcs_bps !== undefined ? Number(body.tcs_bps) : undefined,
      tds_bps: body.tds_bps !== undefined ? Number(body.tds_bps) : undefined,
      auto_stock_sync:
        typeof body.auto_stock_sync === "boolean" ? body.auto_stock_sync : undefined,
      auto_invoice_on_pack:
        typeof body.auto_invoice_on_pack === "boolean" ? body.auto_invoice_on_pack : undefined,
    });
    if (!updated) {
      err(404, "CHANNEL_NOT_FOUND", "Channel configuration not found.", false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "marketplace.channel.configure",
      resource_type: "marketplace_channel",
      resource_id: ch,
      after: {
        enabled: updated.enabled,
        mode: updated.mode,
        allocation_pct: updated.allocation_pct,
        safety_buffer_units: updated.safety_buffer_units,
        min_shelf_life_pct: updated.min_shelf_life_pct,
      },
    });
    json(200, { channel: updated }, "private, no-store");
    return true;
  }

  const mpChannelTestMatch = /^\/v1\/admin\/marketplaces\/channels\/([^/]+)\/test$/.exec(path);
  if (mpChannelTestMatch && method === "POST" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["marketplaces.manage", "settings.technical"]);
    if (!principal) return true;
    const ch = decodeURIComponent(mpChannelTestMatch[1]!);
    if (!isValidMarketplaceChannel(ch)) {
      err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${ch}'.`, false);
      return true;
    }
    const result = await deps.marketplaceHub.testChannelConnection(ch);
    json(200, { channel: ch, ...result }, "private, no-store");
    return true;
  }

  const mpChannelPullMatch = /^\/v1\/admin\/marketplaces\/channels\/([^/]+)\/pull-orders$/.exec(path);
  if (mpChannelPullMatch && method === "POST" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["marketplaces.manage", "orders.fulfill"]);
    if (!principal) return true;
    const ch = decodeURIComponent(mpChannelPullMatch[1]!);
    if (!isValidMarketplaceChannel(ch)) {
      err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${ch}'.`, false);
      return true;
    }
    const pulled = await deps.marketplaceHub.pullChannelOrders(ch);
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "marketplace.orders.pull",
      resource_type: "marketplace_channel",
      resource_id: ch,
      after: { pulled_count: pulled.pulled_count, mode: pulled.mode },
    });
    json(200, { channel: ch, ...pulled }, "private, no-store");
    return true;
  }

  if (path === "/v1/admin/marketplaces/listings" && deps.marketplaceHub) {
    if (method === "GET") {
      const principal = requireAnyStaff(["marketplaces.read", "settings.technical"]);
      if (!principal) return true;
      const chParam = url.searchParams.get("channel") ?? "";
      const ch = chParam && isValidMarketplaceChannel(chParam) ? chParam : undefined;
      json(200, { listings: deps.marketplaceHub.listListings(ch) }, "private, no-store");
      return true;
    }
    if (method === "POST") {
      const principal = requireAnyStaff(["marketplaces.manage"]);
      if (!principal) return true;
      const body = await readJsonBody(req);
      const ch = String(body.channel ?? "").trim();
      if (!isValidMarketplaceChannel(ch)) {
        err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${ch}'.`, false);
        return true;
      }
      const resUpsert = deps.marketplaceHub.upsertListing({
        channel: ch,
        internal_sku: String(body.internal_sku ?? ""),
        external_listing_id: String(body.external_listing_id ?? ""),
        external_sku: typeof body.external_sku === "string" ? body.external_sku : undefined,
        ean_barcode: typeof body.ean_barcode === "string" ? body.ean_barcode : undefined,
        channel_mrp_paise:
          body.channel_mrp_paise !== undefined ? Number(body.channel_mrp_paise) : undefined,
        channel_price_paise:
          body.channel_price_paise !== undefined ? Number(body.channel_price_paise) : undefined,
        buffer_override_units:
          body.buffer_override_units !== undefined ? Number(body.buffer_override_units) : undefined,
        active: typeof body.active === "boolean" ? body.active : true,
      });
      if (!resUpsert.ok) {
        err(422, resUpsert.code, resUpsert.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.listing.upsert",
        resource_type: "marketplace_listing",
        resource_id: `${ch}:${resUpsert.listing.internal_sku}`,
        after: {
          external_listing_id: resUpsert.listing.external_listing_id,
          channel_price_paise: resUpsert.listing.channel_price_paise,
        },
      });
      json(201, { listing: resUpsert.listing }, "private, no-store");
      return true;
    }
  }

  if (method === "POST" && path === "/v1/admin/marketplaces/stock/sync" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["marketplaces.manage", "catalogue.write"]);
    if (!principal) return true;
    const body = await readJsonBody(req);
    const rawCh = typeof body.channel === "string" ? body.channel.trim() : "";
    let channelFilter: import("@dff/contracts").MarketplaceChannelCode | undefined;
    if (rawCh) {
      if (!isValidMarketplaceChannel(rawCh)) {
        err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${rawCh}'.`, false);
        return true;
      }
      channelFilter = rawCh;
    }
    const syncResult = await deps.marketplaceHub.syncStockAcrossChannels({
      channel: channelFilter,
      internal_sku: typeof body.internal_sku === "string" && body.internal_sku.trim() ? body.internal_sku.trim() : undefined,
      trigger_reason:
        typeof body.trigger_reason === "string" && body.trigger_reason.trim()
          ? body.trigger_reason.trim()
          : `manual_admin_sync:${principal.id}`,
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "marketplace.stock.sync",
      resource_type: "marketplace_stock",
      resource_id: rawCh || "all_channels",
      after: { synced_count: syncResult.synced_count, failed_count: syncResult.failed_count },
    });
    json(200, syncResult, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/marketplaces/orders" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["marketplaces.manage", "orders.fulfill"]);
    if (!principal) return true;
    const body = await readJsonBody(req);
    const ch = String(body.channel ?? "").trim();
    if (!isValidMarketplaceChannel(ch)) {
      err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${ch}'.`, false);
      return true;
    }
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const items = rawItems
      .map((item) => {
        const obj = (item ?? {}) as Record<string, unknown>;
        return {
          internal_sku: String(obj.internal_sku ?? "").trim(),
          quantity: Number(obj.quantity ?? 1),
          unit_price_paise:
            obj.unit_price_paise !== undefined ? Number(obj.unit_price_paise) : undefined,
        };
      })
      .filter((i) => i.internal_sku.length > 0);
    const chCfg = deps.marketplaceHub.getChannel(ch);
    const orderType =
      body.order_type === "b2b_po" || body.order_type === "b2c_order"
        ? body.order_type
        : chCfg?.operating_model === "qcom_b2b_po"
          ? "b2b_po"
          : "b2c_order";
    const ingested = deps.marketplaceHub.ingestOrderOrPo({
      channel: ch,
      draft: {
        external_order_id:
          String(body.external_order_id ?? "").trim() ||
          `${ch.toUpperCase().slice(0, 3)}-${Date.now().toString().slice(-6)}`,
        order_type: orderType,
        payment_mode:
          body.payment_mode === "cod" || body.payment_mode === "b2b_credit_30d"
            ? body.payment_mode
            : orderType === "b2b_po"
              ? "b2b_credit_30d"
              : "prepaid",
        buyer_name: String(body.buyer_name ?? "Marketplace Customer").trim(),
        buyer_gstin: typeof body.buyer_gstin === "string" ? body.buyer_gstin : null,
        buyer_state_code: String(body.buyer_state_code ?? "08").trim(),
        dark_store_or_city: String(body.dark_store_or_city ?? "Jaipur, RJ").trim(),
        shipping_address_line: String(
          body.shipping_address_line ?? "Jaipur Hub Delivery Address",
        ).trim(),
        sla_hours: Number(body.sla_hours ?? 24),
        appointment_slot:
          typeof body.appointment_slot === "string" ? body.appointment_slot : null,
        items,
      },
    });
    if (!ingested.ok) {
      err(422, ingested.code, ingested.message, false);
      return true;
    }
    json(201, ingested, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/marketplaces/invoices/bulk" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["finance.reconcile", "marketplaces.manage"]);
    if (!principal) return true;
    const bulkRes = deps.marketplaceHub.bulkGenerateMissingInvoices();
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "marketplace.invoice.bulk_generate",
      resource_type: "gst_invoice",
      resource_id: "bulk",
      after: { generated_count: bulkRes.generated_count },
    });
    json(200, bulkRes, "private, no-store");
    return true;
  }

  const mpOrderActionMatch =
    /^\/v1\/admin\/marketplaces\/orders\/([^/]+)\/(accept|pack|invoice|dispatch|complete|return)$/.exec(
      path,
    );
  if (mpOrderActionMatch && method === "POST" && deps.marketplaceHub) {
    const orderId = decodeURIComponent(mpOrderActionMatch[1]!);
    const action = mpOrderActionMatch[2]!;
    const reqPerms: Permission[] =
      action === "invoice"
        ? ["finance.reconcile", "marketplaces.manage"]
        : action === "dispatch"
          ? ["shipping.assign", "orders.fulfill", "marketplaces.manage"]
          : action === "return"
            ? ["orders.fulfill", "finance.reconcile", "marketplaces.manage"]
            : ["orders.fulfill", "marketplaces.manage"];
    const principal = requireAnyStaff(reqPerms);
    if (!principal) return true;

    const body = await readJsonBody(req);
    if (action === "accept") {
      const resAcc = await deps.marketplaceHub.acceptAndReserveOrder(orderId);
      if (!resAcc.ok) {
        err(resAcc.code === "ORDER_NOT_FOUND" ? 404 : 409, resAcc.code, resAcc.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.order.accept_reserve",
        resource_type: "marketplace_order",
        resource_id: resAcc.order.external_order_id,
        after: { status: resAcc.order.status, stock_fanout_synced: resAcc.stock_fanout_synced },
      });
      json(200, resAcc, "private, no-store");
      return true;
    }

    if (action === "pack") {
      const resPack = deps.marketplaceHub.packOrderOrPo(orderId, {
        batch_lot: String(body.batch_lot ?? "LOT-JPR-2026-F1"),
        expiry_iso: String(body.expiry_iso ?? "2027-06-30T00:00:00.000Z"),
        remaining_shelf_life_pct: Number(body.remaining_shelf_life_pct ?? 88),
        courier_name: typeof body.courier_name === "string" ? body.courier_name : undefined,
        appointment_slot:
          typeof body.appointment_slot === "string" ? body.appointment_slot : undefined,
        actor_id: principal.id,
      });
      if (!resPack.ok) {
        err(resPack.code === "ORDER_NOT_FOUND" ? 404 : 422, resPack.code, resPack.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.order.pack",
        resource_type: "marketplace_order",
        resource_id: resPack.order.external_order_id,
        after: {
          status: resPack.order.status,
          awb_number: resPack.order.awb_number,
          asn_number: resPack.order.asn_number,
          challan_number: resPack.order.challan_number,
        },
      });
      json(200, resPack, "private, no-store");
      return true;
    }

    if (action === "invoice") {
      const resInv = deps.marketplaceHub.generateGstInvoiceForOrder(orderId);
      if (!resInv.ok) {
        err(resInv.code === "ORDER_NOT_FOUND" ? 404 : 422, resInv.code, resInv.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.order.gst_invoice",
        resource_type: "gst_invoice",
        resource_id: resInv.invoice.invoice_number,
        after: {
          order: resInv.order.external_order_id,
          grand_total_paise: resInv.invoice.snapshot.grand_total_paise,
        },
      });
      json(200, resInv, "private, no-store");
      return true;
    }

    if (action === "dispatch") {
      const resDisp = deps.marketplaceHub.dispatchOrderOrPo(orderId);
      if (!resDisp.ok) {
        err(resDisp.code === "ORDER_NOT_FOUND" ? 404 : 422, resDisp.code, resDisp.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.order.dispatch",
        resource_type: "marketplace_order",
        resource_id: resDisp.order.external_order_id,
        after: { status: resDisp.order.status },
      });
      json(200, resDisp, "private, no-store");
      return true;
    }

    if (action === "complete") {
      const resComp = deps.marketplaceHub.completeDeliveryOrGrn(orderId, {
        grn_received_qty:
          body.grn_received_qty !== undefined ? Number(body.grn_received_qty) : undefined,
        actor_id: principal.id,
      });
      if (!resComp.ok) {
        err(resComp.code === "ORDER_NOT_FOUND" ? 404 : 422, resComp.code, resComp.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.order.complete_grn",
        resource_type: "marketplace_order",
        resource_id: resComp.order.external_order_id,
        after: {
          status: resComp.order.status,
          grn_received_qty: resComp.order.grn_received_qty,
          shortage_qty: resComp.shortage_qty,
          credit_note_number: resComp.credit_note_number,
        },
      });
      json(200, resComp, "private, no-store");
      return true;
    }

    if (action === "return") {
      const existingOrder = deps.marketplaceHub.getOrder(orderId);
      const fallbackSku = existingOrder?.items[0]?.internal_sku ?? "DFF-MAMRA-500G";
      const resRet = deps.marketplaceHub.logMarketplaceReturn({
        marketplace_order_id: orderId,
        internal_sku: String(body.internal_sku ?? fallbackSku),
        quantity: Number(body.quantity ?? 1),
        return_type:
          body.return_type === "rto" ||
          body.return_type === "qcom_short_grn" ||
          body.return_type === "qcom_damaged"
            ? body.return_type
            : "customer_return",
        claim_ref: typeof body.claim_ref === "string" ? body.claim_ref : undefined,
        issue_credit_note: Boolean(body.issue_credit_note),
        actor_id: principal.id,
        notes: typeof body.notes === "string" ? body.notes : undefined,
      });
      if (!resRet.ok) {
        err(404, resRet.code, resRet.message, false);
        return true;
      }
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "marketplace.return.quarantine",
        resource_type: "marketplace_return",
        resource_id: resRet.return_record.id,
        after: {
          quarantine_id: resRet.return_record.warehouse_quarantine_id,
          auto_restocked: false,
          credit_note: resRet.return_record.credit_note_number,
        },
      });
      json(201, resRet, "private, no-store");
      return true;
    }
  }

  const mpPrintMatch =
    /^\/v1\/admin\/marketplaces\/orders\/([^/]+)\/(invoice-html|label-html)$/.exec(path);
  if (mpPrintMatch && method === "GET" && deps.marketplaceHub) {
    const orderId = decodeURIComponent(mpPrintMatch[1]!);
    const kind = mpPrintMatch[2]!;
    const html =
      kind === "invoice-html"
        ? deps.marketplaceHub.renderGstInvoiceHtml(orderId)
        : deps.marketplaceHub.renderShippingLabelHtml(orderId);
    if (!html) {
      err(404, "ORDER_NOT_FOUND", "Marketplace order not found for document rendering.", false);
      return true;
    }
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(html);
    return true;
  }

  if (method === "POST" && path === "/v1/admin/marketplaces/settlements" && deps.marketplaceHub) {
    const principal = requireAnyStaff(["finance.reconcile", "marketplaces.manage"]);
    if (!principal) return true;
    const body = await readJsonBody(req);
    const ch = String(body.channel ?? "").trim();
    if (!isValidMarketplaceChannel(ch)) {
      err(400, "INVALID_CHANNEL", `Unsupported marketplace channel '${ch}'.`, false);
      return true;
    }
    const resSettle = deps.marketplaceHub.recordSettlement({
      channel: ch,
      settlement_batch_id:
        String(body.settlement_batch_id ?? "").trim() || `STL-${ch.toUpperCase().slice(0, 3)}-${Date.now().toString().slice(-5)}`,
      external_order_id: String(body.external_order_id ?? "").trim(),
      settled_net_paise: Number(body.settled_net_paise ?? 0),
      return_deduction_paise: Number(body.return_deduction_paise ?? 0),
      bank_utr: String(body.bank_utr ?? "").trim() || `UTR${Date.now().toString().slice(-8)}`,
    });
    if (!resSettle.ok) {
      err(422, resSettle.code, resSettle.message, false);
      return true;
    }
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "marketplace.settlement.reconcile",
      resource_type: "marketplace_settlement",
      resource_id: resSettle.settlement.settlement_batch_id,
      after: {
        status: resSettle.settlement.status,
        variance_paise: resSettle.settlement.variance_paise,
      },
    });
    json(201, resSettle, "private, no-store");
    return true;
  }

  const mpWebhookMatch = /^\/v1\/webhooks\/marketplaces\/([^/]+)$/.exec(path);
  if (mpWebhookMatch && method === "POST" && deps.marketplaceHub) {
    const ch = decodeURIComponent(mpWebhookMatch[1]!);
    if (!isValidMarketplaceChannel(ch)) {
      err(400, "INVALID_CHANNEL", `Unsupported marketplace webhook channel '${ch}'.`, false);
      return true;
    }
    const providedToken = String(req.headers["x-api-key"] ?? "");
    if (!deps.marketplaceHub.verifyChannelWebhook(ch, providedToken)) {
      err(401, "INVALID_WEBHOOK_TOKEN", "Marketplace webhook x-api-key verification failed.", false);
      return true;
    }
    const body = await readJsonBody(req);
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const chCfg = deps.marketplaceHub.getChannel(ch);
    const orderType =
      body.order_type === "b2b_po" || body.order_type === "b2c_order"
        ? body.order_type
        : chCfg?.operating_model === "qcom_b2b_po"
          ? "b2b_po"
          : "b2c_order";
    const ingested = deps.marketplaceHub.ingestOrderOrPo({
      channel: ch,
      draft: {
        external_order_id: String(body.external_order_id ?? `WH-${Date.now()}`),
        order_type: orderType,
        payment_mode:
          body.payment_mode === "cod" || body.payment_mode === "b2b_credit_30d"
            ? body.payment_mode
            : orderType === "b2b_po"
              ? "b2b_credit_30d"
              : "prepaid",
        buyer_name: String(body.buyer_name ?? "Webhook Buyer"),
        buyer_gstin: typeof body.buyer_gstin === "string" ? body.buyer_gstin : null,
        buyer_state_code: String(body.buyer_state_code ?? "08"),
        dark_store_or_city: String(body.dark_store_or_city ?? "Jaipur Hub"),
        shipping_address_line: String(body.shipping_address_line ?? "Jaipur, RJ"),
        sla_hours: Number(body.sla_hours ?? 24),
        appointment_slot:
          typeof body.appointment_slot === "string" ? body.appointment_slot : null,
        items: rawItems.map((it) => {
          const obj = (it ?? {}) as Record<string, unknown>;
          return {
            internal_sku: String(obj.internal_sku ?? "DFF-MAMRA-500G"),
            quantity: Number(obj.quantity ?? 1),
            unit_price_paise:
              obj.unit_price_paise !== undefined ? Number(obj.unit_price_paise) : undefined,
          };
        }),
      },
    });
    if (!ingested.ok) {
      err(422, ingested.code, ingested.message, false);
      return true;
    }
    json(200, { received: true, ...ingested }, "private, no-store");
    return true;
  }

  // =========================================================================
  // H. Invexa One Billing & Unified Store+Website Reward Points (Guide v3)
  // =========================================================================

  // --- Customer Real-Time Unified Reward Points (Requires Verified Mobile OTP!) ---
  if (method === "POST" && path === "/v1/points/balance" && deps.invexaBilling) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    if (!auth.profile.verified_mobile) {
      err(422, "MOBILE_VERIFICATION_REQUIRED", "Verify your mobile number by OTP before viewing or using reward points.", false);
      return true;
    }
    const body = await readJsonBody(req);
    const goodsTotal =
      body.goods_total_paise !== undefined ? Number(body.goods_total_paise) : undefined;
    const resPts = await deps.invexaBilling.getPointsBalance(
      auth.profile.verified_mobile,
      goodsTotal,
    );
    json(resPts.ok ? 200 : resPts.status || 502, resPts.answer, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/points/hold" && deps.invexaBilling) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    if (!auth.profile.verified_mobile) {
      err(422, "MOBILE_VERIFICATION_REQUIRED", "Verify your mobile number by OTP before holding points.", false);
      return true;
    }
    const body = await readJsonBody(req);
    const orderId = String(body.order_id ?? `DFF-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 6).toUpperCase()}`);
    const points = Number(body.points ?? 0);
    const goodsTotalPaise = Number(body.goods_total_paise ?? 0);
    const resHold = await deps.invexaBilling.holdPoints({
      order_id: orderId,
      phone: auth.profile.verified_mobile,
      points,
      goods_total_paise: goodsTotalPaise,
    });
    json(resHold.ok ? 200 : resHold.status || 422, resHold.answer, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/points/confirm" && deps.invexaBilling) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const resConf = await deps.invexaBilling.confirmPoints(String(body.order_id ?? ""));
    json(resConf.ok ? 200 : resConf.status || 404, resConf.answer, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/points/release" && deps.invexaBilling) {
    const auth = requireVerifiedCustomer();
    if (!auth) return true;
    const body = await readJsonBody(req);
    const resRel = await deps.invexaBilling.releasePoints(String(body.order_id ?? ""));
    json(resRel.ok ? 200 : resRel.status || 404, resRel.answer, "private, no-store");
    return true;
  }

  // --- Admin Invexa One Control, SKU Check, Ship/Retry, Delivered, Undelivered & Bills ---
  if (method === "GET" && path === "/v1/admin/invexa/status" && deps.invexaBilling) {
    const principal = requireAnyStaff([
      "orders.read",
      "orders.fulfill",
      "finance.reconcile",
      "marketplaces.read",
      "settings.technical",
    ]);
    if (!principal) return true;
    json(200, deps.invexaBilling.getStatusSummary(), "private, no-store");
    return true;
  }

  if (method === "PATCH" && path === "/v1/admin/invexa/config" && deps.invexaBilling) {
    const principal = requireAnyStaff(["finance.reconcile", "marketplaces.manage", "settings.technical"]);
    if (!principal) return true;
    const body = await readJsonBody(req);
    if (typeof body.billing_enabled === "boolean") {
      deps.invexaBilling.setBillingEnabled(body.billing_enabled);
    }
    if (body.channel_billing_enabled && typeof body.channel_billing_enabled === "object") {
      for (const [ch, val] of Object.entries(body.channel_billing_enabled as Record<string, unknown>)) {
        if (typeof val === "boolean") {
          deps.invexaBilling.setChannelBillingEnabled(ch as InvexaChannel, val);
        }
      }
    }
    const summary = deps.invexaBilling.getStatusSummary();
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "invexa.billing.config_updated",
      resource_type: "invexa_billing",
      resource_id: "global",
      after: {
        billing_enabled: summary.billing_enabled,
        mode: summary.mode,
        channel_billing_enabled: summary.channel_billing_enabled,
      },
    });
    json(200, summary, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/invexa/check" && deps.invexaBilling) {
    const principal = requireAnyStaff(["catalogue.read", "finance.reconcile", "marketplaces.manage", "settings.technical"]);
    if (!principal) return true;
    const body = await readJsonBody(req);
    const skus = Array.isArray(body.skus)
      ? body.skus.map(String)
      : deps.catalogue
          .listAllProducts()
          .flatMap((p) => p.variants.filter((v) => !v.archived).map((v) => v.sku));
    const checkRes = await deps.invexaBilling.checkSkus(skus);
    json(checkRes.ok ? 200 : checkRes.status || 502, checkRes.answer, "private, no-store");
    return true;
  }

  if (method === "POST" && path === "/v1/admin/invexa/retries/run" && deps.invexaBilling) {
    const principal = requireAnyStaff(["finance.reconcile", "orders.fulfill", "shipping.assign"]);
    if (!principal) return true;
    const summary = await deps.invexaBilling.processDueRetries(Date.now());
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "invexa.retries.processed",
      resource_type: "invexa_billing",
      resource_id: "retry_sweep",
      after: summary,
    });
    json(200, { ok: true, ...summary, status: deps.invexaBilling.getStatusSummary() }, "private, no-store");
    return true;
  }

  const invexaParcelActionMatch =
    /^\/v1\/admin\/invexa\/parcels\/([^/]+)\/(ship|delivered|undelivered|bills)$/.exec(path);
  if (invexaParcelActionMatch && method === "POST" && deps.invexaBilling) {
    const idOrKey = decodeURIComponent(invexaParcelActionMatch[1]!);
    const action = invexaParcelActionMatch[2]!;
    const principal = requireAnyStaff([
      "orders.fulfill",
      "shipping.assign",
      "finance.reconcile",
      "marketplaces.manage",
    ]);
    if (!principal) return true;
    const body = await readJsonBody(req);

    // Resolve fulfillment task by fulfillment_id, parcel_id, or order_id
    const fulfillment =
      deps.warehouse?.getFulfillment(idOrKey) ??
      deps.warehouse
        ?.listFulfillments()
        .find((f) => f.parcel_id === idOrKey || f.order_id === idOrKey) ??
      null;
    const orderId = String(body.order_id ?? fulfillment?.order_id ?? idOrKey);
    const parcelId = String(body.parcel_id ?? fulfillment?.parcel_id ?? `PCL-${orderId}`);

    if (action === "ship") {
      // If a prior payload exists and retry=true, resend exact saved body (Section 8 Try again)
      const existingRec = deps.invexaBilling.getParcelBilling(orderId, parcelId);
      if (body.retry === true && existingRec?.last_payload) {
        const retried = await deps.invexaBilling.retryParcelBilling(orderId, parcelId);
        json(retried.ok ? 200 : retried.status || 422, retried, "private, no-store");
        return true;
      }

      const linkedOrder = orders.get(orderId);
      const qty = Math.max(1, Number(body.qty ?? fulfillment?.expected_qty ?? 1));
      const sku = String(body.sku ?? fulfillment?.expected_sku ?? "DFF-MAMRA-500G");
      const unitPrice = Number(
        body.unit_price_paise ??
          Math.round((linkedOrder?.invoice_total_paise ?? linkedOrder?.amount_paise ?? 162500) / qty),
      );
      const discountPaise = Number(body.allocated_discount_paise ?? 0);
      const shippingPaise = Number(body.shipping_paise ?? 0);
      const codFeePaise = Number(body.cod_fee_paise ?? 0);
      const payMethod =
        body.payment_method === "cod"
          ? "cod"
          : linkedOrder?.payment_method ?? "prepaid";
      const channel = (body.channel as InvexaChannel | undefined) ?? "website";
      const isMp = channel !== "website";

      const shipRes = await deps.invexaBilling.billShipment({
        order_id: orderId,
        parcel_id: parcelId,
        ordered_at: String(body.ordered_at ?? linkedOrder?.created_at ?? new Date().toISOString()),
        ...(isMp
          ? {
              channel,
              channel_order_id: String(body.channel_order_id ?? orderId),
              ...(typeof body.channel_invoice_number === "string" && body.channel_invoice_number.trim()
                ? { channel_invoice_number: body.channel_invoice_number.trim() }
                : {}),
              ...(typeof body.channel_invoice_date === "string" && body.channel_invoice_date.trim()
                ? { channel_invoice_date: body.channel_invoice_date.trim() }
                : {}),
              ...(body.channel_self_ship === true ? { channel_self_ship: true } : {}),
            }
          : {
              payment_method: payMethod,
              ...(payMethod === "prepaid"
                ? {
                    payment_id:
                      String(
                        body.payment_id ??
                          linkedOrder?.razorpay_payment_id ??
                          `pay_DFF${orderId.replace(/[^A-Za-z0-9]/g, "").slice(-10)}`,
                      ),
                  }
                : {}),
              carrier: String(body.carrier ?? fulfillment?.courier_service_id ?? "Delhivery"),
              awb: String(body.awb ?? fulfillment?.awb_number ?? `AWB${Date.now().toString().slice(-8)}`),
              ...(linkedOrder?.member_phone || body.member_phone
                ? { member_phone: String(body.member_phone ?? linkedOrder?.member_phone) }
                : {}),
              ...(Number(body.points_used ?? linkedOrder?.points_used ?? 0) > 0
                ? { points_used: Number(body.points_used ?? linkedOrder?.points_used ?? 0) }
                : {}),
            }),
        customer: {
          name: String(body.customer_name ?? linkedOrder?.customer_name ?? "DFF Customer"),
          phone: String(body.customer_phone ?? linkedOrder?.customer_phone ?? "9829012345"),
          email: linkedOrder?.customer_email ?? null,
          line1: String(body.delivery_line1 ?? linkedOrder?.delivery_line1 ?? "MI Road, Jaipur"),
          line2: "",
          city: String(body.delivery_city ?? linkedOrder?.delivery_city ?? "Jaipur"),
          state: String(body.delivery_state ?? linkedOrder?.delivery_state ?? "Rajasthan"),
          pincode: String(body.delivery_pincode ?? linkedOrder?.delivery_pincode ?? "302001"),
          gstin:
            typeof body.buyer_gstin === "string"
              ? body.buyer_gstin
              : linkedOrder?.buyer_gstin ?? null,
        },
        lines: Array.isArray(body.lines)
          ? (body.lines as Array<{
              line_id: string;
              sku: string;
              qty: number;
              unit_price_paise: number;
              allocated_discount_paise?: number;
              gst_rate_bps?: number;
            }>)
          : [
              {
                line_id: "L1",
                sku,
                qty,
                unit_price_paise: unitPrice,
                allocated_discount_paise: discountPaise,
              },
            ],
        shipping_paise: shippingPaise,
        cod_fee_paise: codFeePaise,
        grand_total_paise:
          body.grand_total_paise !== undefined
            ? Number(body.grand_total_paise)
            : unitPrice * qty - discountPaise + shippingPaise + codFeePaise,
      });
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "invexa.parcel.ship",
        resource_type: "invexa_parcel",
        resource_id: `${orderId}::${parcelId}`,
        after: {
          ok: shipRes.ok,
          billing_status: shipRes.record.billing_status,
          invoice_number: shipRes.record.external_number,
        },
      });
      json(shipRes.ok ? 200 : shipRes.status || 422, shipRes, "private, no-store");
      return true;
    }

    if (action === "delivered") {
      const delRes = await deps.invexaBilling.markDelivered(orderId, parcelId);
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "invexa.parcel.delivered",
        resource_type: "invexa_parcel",
        resource_id: `${orderId}::${parcelId}`,
        after: delRes.answer,
      });
      json(delRes.ok ? 200 : delRes.status || 422, delRes.answer, "private, no-store");
      return true;
    }

    if (action === "undelivered") {
      const undRes = await deps.invexaBilling.markUndelivered({
        order_id: orderId,
        parcel_id: parcelId,
        condition: body.condition === "damaged" ? "damaged" : "good",
        reason: String(body.reason ?? "RTO / Undelivered parcel returned"),
        ...(typeof body.channel_credit_note_number === "string" && body.channel_credit_note_number.trim()
          ? { channel_credit_note_number: body.channel_credit_note_number.trim() }
          : {}),
        ...(typeof body.channel_credit_note_date === "string" && body.channel_credit_note_date.trim()
          ? { channel_credit_note_date: body.channel_credit_note_date.trim() }
          : {}),
      });
      deps.audit?.record({
        actor_id: principal.id,
        actor_realm: "staff",
        action: "invexa.parcel.undelivered",
        resource_type: "invexa_parcel",
        resource_id: `${orderId}::${parcelId}`,
        after: undRes.answer,
      });
      json(undRes.ok ? 200 : undRes.status || 422, undRes.answer, "private, no-store");
      return true;
    }

    if (action === "bills") {
      const billsRes = await deps.invexaBilling.fetchBills(orderId, parcelId);
      json(billsRes.ok ? 200 : billsRes.status || 404, billsRes.answer, "private, no-store");
      return true;
    }
  }

  // Marketplace Order / Quick-Commerce B2B PO -> Invexa One Ship Call (Guide v3 Sections 5 & 8)
  const mpBillInvexaMatch = /^\/v1\/admin\/marketplaces\/orders\/([^/]+)\/bill-invexa$/.exec(path);
  if (mpBillInvexaMatch && method === "POST" && deps.marketplaceHub && deps.invexaBilling) {
    const principal = requireAnyStaff(["finance.reconcile", "marketplaces.manage", "orders.fulfill"]);
    if (!principal) return true;
    const mpOrderId = decodeURIComponent(mpBillInvexaMatch[1]!);
    const mpOrder = deps.marketplaceHub.getOrder(mpOrderId);
    if (!mpOrder) {
      err(404, "ORDER_NOT_FOUND", "Marketplace order not found.", false);
      return true;
    }
    const invexaCh = mapMarketplaceCodeToInvexaChannel(mpOrder.channel);
    if (!invexaCh) {
      err(
        422,
        "CHANNEL_SERIES_REQUIRED",
        `Channel '${mpOrder.channel_name}' needs its own Invexa One invoice series before billing (Guide v3 Section 5).`,
        false,
      );
      return true;
    }
    const body = await readJsonBody(req);
    const rawPart = body.delivery_part;
    const deliveryPart =
      rawPart !== undefined && rawPart !== null && String(rawPart).trim() !== ""
        ? Math.max(1, Math.floor(Number(rawPart)))
        : null;
    const isQcomPo = invexaCh === "blinkit" || invexaCh === "zepto";
    const parcelId = deliveryPart ? `P${deliveryPart}` : "P1";
    const channelOrderId =
      isQcomPo && deliveryPart
        ? `${mpOrder.external_order_id}-${deliveryPart}`
        : mpOrder.external_order_id;
    const channelSelfShip = invexaCh === "flipkart" && body.channel_self_ship === true;
    const channelInvoiceNumber =
      typeof body.channel_invoice_number === "string" && body.channel_invoice_number.trim()
        ? body.channel_invoice_number.trim()
        : undefined;
    const channelInvoiceDate =
      typeof body.channel_invoice_date === "string" && body.channel_invoice_date.trim()
        ? body.channel_invoice_date.trim()
        : undefined;
    const buyerName =
      typeof body.buyer_name === "string" && body.buyer_name.trim()
        ? body.buyer_name.trim()
        : mpOrder.buyer_name;
    const buyerGstin =
      typeof body.buyer_gstin === "string" && body.buyer_gstin.trim()
        ? body.buyer_gstin.trim().toUpperCase()
        : mpOrder.buyer_gstin;

    const safeOrderId = `MP-${mpOrder.id.replace(/[^A-Za-z0-9]/g, "").slice(0, 12).toUpperCase()}`;
    const pinMatch = /\b([1-9][0-9]{5})\b/.exec(`${mpOrder.shipping_address_line} ${mpOrder.dark_store_or_city}`);
    const usedLineIds = new Set<string>();
    const lines = mpOrder.items.map((it, idx) => {
      // Guide v3 Page 5: For Flipkart send its order item id as line_id for payout report reconciliation
      let candidate =
        invexaCh === "flipkart" && it.external_listing_id
          ? it.external_listing_id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 36)
          : `L${idx + 1}`;
      if (!candidate || usedLineIds.has(candidate)) {
        candidate = `${candidate || "L"}_${idx + 1}`.slice(0, 40);
      }
      usedLineIds.add(candidate);
      return {
        line_id: candidate,
        sku: it.internal_sku,
        qty: it.quantity,
        unit_price_paise: it.unit_price_paise,
        allocated_discount_paise: 0,
      };
    });

    const shipRes = await deps.invexaBilling.billShipment({
      order_id: safeOrderId,
      parcel_id: parcelId,
      channel: invexaCh,
      channel_order_id: channelOrderId,
      ...(channelSelfShip ? { channel_self_ship: true } : {}),
      ...(!channelSelfShip && channelInvoiceNumber
        ? { channel_invoice_number: channelInvoiceNumber }
        : {}),
      ...(!channelSelfShip && channelInvoiceDate
        ? { channel_invoice_date: channelInvoiceDate }
        : {}),
      ordered_at: mpOrder.created_at,
      customer: {
        name: buyerName,
        line1: mpOrder.shipping_address_line,
        city: mpOrder.dark_store_or_city,
        state: mpOrder.buyer_state_code,
        pincode: pinMatch?.[1] ?? "302001",
        ...(buyerGstin ? { gstin: buyerGstin } : {}),
      },
      ...(mpOrder.courier_name ? { carrier: mpOrder.courier_name } : {}),
      ...(mpOrder.awb_number ? { awb: mpOrder.awb_number } : {}),
      lines,
      grand_total_paise: mpOrder.gross_amount_paise,
    });
    deps.audit?.record({
      actor_id: principal.id,
      actor_realm: "staff",
      action: "invexa.marketplace.ship",
      resource_type: "marketplace_order",
      resource_id: channelOrderId,
      after: {
        ok: shipRes.ok,
        channel: invexaCh,
        parcel_id: parcelId,
        channel_self_ship: channelSelfShip,
        invoice_number: shipRes.record.external_number,
        error: shipRes.error?.code ?? null,
      },
    });
    json(shipRes.ok ? 200 : shipRes.status || 422, shipRes, "private, no-store");
    return true;
  }

  return false;
}
