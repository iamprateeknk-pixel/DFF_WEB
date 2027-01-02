import { InvexaBillingService } from "../integrations/invexa/invexa-billing-service.js";
import { allocateDiscountPaise } from "../modules/promotion/discount-allocator.js";

/**
 * Sequential Live Test-Company Acceptance Runner for Invexa One Billing (Guide v3 Sections 10–12)
 * - Strictly sends calls ONE AFTER ANOTHER (never in bulk — Guide v3 Page 11 Q10)
 * - Safety guard: requires `--mock` OR `--confirm-test-company` with INVEXA_URL & INVEXA_KEY
 * - Runs all Step 1 tests (#1–#11, #18, #22) by default; add `--include-later` for Step 2 [LATER] (#13, #14, #20, #21)
 *
 * Usage:
 *   Mock dry-run:
 *     node apps/commerce-api/dist/scripts/invexa-test-company-verify.js --mock --include-later
 *   Live Invexa One test company (Step 1):
 *     INVEXA_URL=https://invexaretail.com/v1/channels/hooks/<test_co>/website \
 *     INVEXA_KEY=<test_key> \
 *     node apps/commerce-api/dist/scripts/invexa-test-company-verify.js --confirm-test-company
 */

interface StepOutcome {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
}

const DEFAULT_SKUS = [
  "DFF-MAMRA-250G",
  "DFF-MAMRA-500G",
  "DFF-MAMRA-1KG",
  "DFF-W180-250G",
  "DFF-W180-500G",
  "DFF-W180-1KG",
  "DFF-WAL-250G",
  "DFF-WAL-500G",
  "DFF-MDJ-500G",
  "DFF-MDJ-1KG",
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const useMock = args.has("--mock");
  const confirmTestCompany = args.has("--confirm-test-company");
  const includeLater = args.has("--include-later");
  const skuPrimary = process.env.INVEXA_TEST_SKU ?? "DFF-MAMRA-500G";
  const skuSecondary = process.env.INVEXA_TEST_SKU_2 ?? "DFF-W180-250G";

  if (!useMock && !confirmTestCompany) {
    console.error(
      "Refusing to run without --mock or --confirm-test-company.\n" +
        "Guide v3 Section 10: Use ONLY the Invexa One test company key — a live key creates real GST bills!",
    );
    process.exit(2);
  }

  const invexaUrl = useMock ? "" : (process.env.INVEXA_URL ?? "").trim();
  const invexaKey = useMock ? "" : (process.env.INVEXA_KEY ?? "").trim();
  if (!useMock && (!invexaUrl || !invexaKey)) {
    console.error("Missing INVEXA_URL or INVEXA_KEY for --confirm-test-company mode.");
    process.exit(2);
  }

  const svc = new InvexaBillingService({
    billingEnabled: true,
    invexaUrl: invexaUrl || undefined,
    invexaKey: invexaKey || undefined,
  });
  if (includeLater) {
    svc.setChannelBillingEnabled("amazon", true);
    svc.setChannelBillingEnabled("flipkart", true);
  }

  const runTag = `T${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);
  const paceMs = useMock ? 0 : 250; // Strict sequential pacing against live Invexa test server
  const outcomes: StepOutcome[] = [];

  const record = (id: string, name: string, ok: boolean, detail: string) => {
    outcomes.push({ id, name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"} [${id}] ${name} — ${detail}`);
  };

  console.log(
    `\n=== Invexa One Guide v3 Sequential Verification (${useMock ? "MOCK" : "LIVE TEST COMPANY"} • run=${runTag} • Step 2 [LATER]=${includeLater ? "ON" : "OFF"}) ===\n`,
  );

  // Test #1: Full SKU check
  const checkRes = await svc.checkSkus(DEFAULT_SKUS);
  const checkOk =
    checkRes.ok &&
    "items" in checkRes.answer &&
    checkRes.answer.items.every((it) => it.found && Boolean(it.hsn_code) && it.gst_rate_bps !== undefined);
  record(
    "T01",
    "check full catalogue SKUs",
    checkOk,
    checkRes.ok && "items" in checkRes.answer
      ? `${checkRes.answer.items.filter((i) => i.found).length}/${checkRes.answer.items.length} SKUs found (${checkRes.answer.company})`
      : `HTTP ${checkRes.status}`,
  );
  await sleep(paceMs);

  // Test #2: Prepaid Rajasthan -> CGST + SGST
  const t2 = await svc.billShipment({
    order_id: `DFF-${runTag}-02`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "prepaid",
    payment_id: `pay_${runTag}02TEST`,
    customer: {
      name: "Test Customer RJ",
      phone: "9829012345",
      line1: "12 MI Road",
      city: "Jaipur",
      state: "Rajasthan",
      pincode: "302001",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}02`,
    lines: [{ line_id: "L1", sku: skuPrimary, qty: 1, unit_price_paise: 162500 }],
    grand_total_paise: 162500,
  });
  record(
    "T02",
    "Prepaid Rajasthan (CGST + SGST)",
    t2.ok && (t2.response?.cgst_paise ?? 0) > 0 && (t2.response?.sgst_paise ?? 0) > 0 && t2.response?.igst_paise === 0,
    t2.ok
      ? `${t2.response?.invoice_number} (CGST ${t2.response?.cgst_paise} + SGST ${t2.response?.sgst_paise})`
      : `${t2.status} ${t2.error?.code}: ${t2.error?.message}`,
  );
  await sleep(paceMs);

  // Test #3: COD Inter-state (Maharashtra) + shipping + COD fee -> IGST
  const t3 = await svc.billShipment({
    order_id: `DFF-${runTag}-03`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "cod",
    customer: {
      name: "Test Customer MH",
      phone: "9829012346",
      line1: "18 Linking Road",
      city: "Mumbai",
      state: "Maharashtra",
      pincode: "400050",
    },
    carrier: "Blue Dart",
    awb: `BLD${runTag}03`,
    lines: [{ line_id: "L1", sku: skuPrimary, qty: 1, unit_price_paise: 162500 }],
    shipping_paise: 9900,
    cod_fee_paise: 4900,
    grand_total_paise: 177300,
  });
  record(
    "T03",
    "COD Inter-State + Shipping & COD Fee (IGST)",
    t3.ok && (t3.response?.igst_paise ?? 0) > 0 && t3.response?.cgst_paise === 0 && t3.response?.total_paise === 177300,
    t3.ok
      ? `${t3.response?.invoice_number} (IGST ${t3.response?.igst_paise}, Total ${t3.response?.total_paise})`
      : `${t3.status} ${t3.error?.code}: ${t3.error?.message}`,
  );
  await sleep(paceMs);

  // Test #4: Three packs with indivisible ₹100 discount (10000 paise / 3)
  const alloc = allocateDiscountPaise(
    [
      { line_id: "L1", eligible_subtotal_paise: 49900 },
      { line_id: "L2", eligible_subtotal_paise: 49900 },
      { line_id: "L3", eligible_subtotal_paise: 49900 },
    ],
    10000,
  );
  const t4Total = 49900 * 3 - 10000;
  const t4 = await svc.billShipment({
    order_id: `DFF-${runTag}-04`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "prepaid",
    payment_id: `pay_${runTag}04TEST`,
    customer: {
      name: "Discount Split Test",
      phone: "9829012347",
      line1: "Tonk Road",
      city: "Jaipur",
      state: "08",
      pincode: "302018",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}04`,
    lines: alloc.map((a) => ({
      line_id: a.line_id,
      sku: skuSecondary,
      qty: 1,
      unit_price_paise: 49900,
      allocated_discount_paise: a.discount_paise,
    })),
    grand_total_paise: t4Total,
  });
  record(
    "T04",
    "Three packs indivisible discount exact paisa match",
    t4.ok && t4.response?.total_paise === t4Total,
    t4.ok ? `${t4.response?.invoice_number} (Total ${t4.response?.total_paise})` : `${t4.status} ${t4.error?.code}`,
  );
  await sleep(paceMs);

  // Test #5: Repeat identical ship call -> same invoice, repeated: true
  const t5 = await svc.retryParcelBilling(`DFF-${runTag}-02`, "P1");
  const t5Ok =
    t5.ok &&
    "response" in t5 &&
    t5.response?.invoice_number === t2.response?.invoice_number &&
    t5.response?.repeated === true;
  record(
    "T05",
    "Idempotent repeat returns same invoice number",
    t5Ok,
    t5Ok && "response" in t5 ? `${t5.response?.invoice_number} (repeated=true)` : `status=${t5.status}`,
  );
  await sleep(paceMs);

  // Test #6: Same IDs with altered qty -> 409 id_used
  const t6 = await svc.billShipment({
    order_id: `DFF-${runTag}-02`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "prepaid",
    payment_id: `pay_${runTag}02TEST`,
    customer: {
      name: "Test Customer RJ",
      phone: "9829012345",
      line1: "12 MI Road",
      city: "Jaipur",
      state: "Rajasthan",
      pincode: "302001",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}02`,
    lines: [{ line_id: "L1", sku: skuPrimary, qty: 2, unit_price_paise: 162500 }],
    grand_total_paise: 325000,
  });
  record(
    "T06",
    "Same IDs with changed qty -> 409 id_used",
    !t6.ok && t6.status === 409 && t6.error?.code === "id_used",
    `HTTP ${t6.status} ${t6.error?.code}`,
  );
  await sleep(paceMs);

  // Test #7: One order split into two parcels (shipping only on P1)
  const t7a = await svc.billShipment({
    order_id: `DFF-${runTag}-07`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "prepaid",
    payment_id: `pay_${runTag}07TEST`,
    customer: {
      name: "Split Order Buyer",
      phone: "9829012348",
      line1: "C-Scheme",
      city: "Jaipur",
      state: "Rajasthan",
      pincode: "302001",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}07A`,
    lines: [{ line_id: "L1", sku: skuPrimary, qty: 1, unit_price_paise: 162500 }],
    shipping_paise: 9900,
    grand_total_paise: 172400,
  });
  await sleep(paceMs);
  const t7b = await svc.billShipment({
    order_id: `DFF-${runTag}-07`,
    parcel_id: "P2",
    ordered_at: nowIso,
    payment_method: "prepaid",
    payment_id: `pay_${runTag}07TEST`,
    customer: {
      name: "Split Order Buyer",
      phone: "9829012348",
      line1: "C-Scheme",
      city: "Jaipur",
      state: "Rajasthan",
      pincode: "302001",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}07B`,
    lines: [{ line_id: "L2", sku: skuSecondary, qty: 1, unit_price_paise: 49900 }],
    shipping_paise: 0,
    grand_total_paise: 49900,
  });
  record(
    "T07",
    "Split order in two parcels (charges on P1 only)",
    t7a.ok && t7b.ok && t7a.response?.invoice_number !== t7b.response?.invoice_number,
    `P1=${t7a.response?.invoice_number ?? "ERR"}, P2=${t7b.response?.invoice_number ?? "ERR"}`,
  );
  await sleep(paceMs);

  // Test #8: Buyer with 15-char GSTIN
  const t8 = await svc.billShipment({
    order_id: `DFF-${runTag}-08`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "prepaid",
    payment_id: `pay_${runTag}08TEST`,
    customer: {
      name: "Jaipur Heritage Hotels Pvt Ltd",
      phone: "9829012349",
      line1: "Civil Lines",
      city: "Jaipur",
      state: "08",
      pincode: "302006",
      gstin: "08AAACC1234A1Z5",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}08`,
    lines: [{ line_id: "L1", sku: skuPrimary, qty: 2, unit_price_paise: 162500 }],
    grand_total_paise: 325000,
  });
  record(
    "T08",
    "B2B buyer with GSTIN",
    t8.ok && t8.record.buyer_gstin === "08AAACC1234A1Z5",
    t8.ok ? `${t8.response?.invoice_number} (GSTIN 08AAACC1234A1Z5)` : `${t8.status} ${t8.error?.code}`,
  );
  await sleep(paceMs);

  // Test #9: Unknown SKU -> 422 & handover blocked
  const t9 = await svc.billShipment({
    order_id: `DFF-${runTag}-09`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "cod",
    customer: {
      name: "Error Check",
      phone: "9829012350",
      line1: "MI Road",
      city: "Jaipur",
      state: "08",
      pincode: "302001",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}09`,
    lines: [{ line_id: "L1", sku: "DFF-NONEXISTENT-999", qty: 1, unit_price_paise: 10000 }],
    grand_total_paise: 10000,
  });
  const gate9 = svc.canHandoverParcel(`DFF-${runTag}-09`, "P1");
  record(
    "T09",
    "Unknown SKU rejected & /handover stays blocked",
    !t9.ok && t9.status === 422 && !gate9.allowed,
    `HTTP ${t9.status} ${t9.error?.code}, handoverAllowed=${gate9.allowed}`,
  );
  await sleep(paceMs);

  // Test #10: Return 1 good, later 1 damaged from 2-pack order (T08)
  const t10a = await svc.billReturn({
    return_id: `RET-${runTag}-10A`,
    order_id: `DFF-${runTag}-08`,
    parcel_id: "P1",
    reason: "Pack 1 returned unopened",
    refund_method: "razorpay",
    refund_reference: `rfnd_${runTag}10A`,
    lines: [{ line_id: "L1", qty: 1, condition: "good" }],
  });
  await sleep(paceMs);
  const t10b = await svc.billReturn({
    return_id: `RET-${runTag}-10B`,
    order_id: `DFF-${runTag}-08`,
    parcel_id: "P1",
    reason: "Pack 2 seal torn",
    refund_method: "razorpay",
    refund_reference: `rfnd_${runTag}10B`,
    lines: [{ line_id: "L1", qty: 1, condition: "damaged" }],
  });
  record(
    "T10",
    "Two credit notes (1 good + 1 damaged)",
    t10a.ok && t10b.ok && t10a.response?.credit_note_number !== t10b.response?.credit_note_number,
    `CN1=${t10a.response?.credit_note_number ?? "ERR"}, CN2=${t10b.response?.credit_note_number ?? "ERR"}`,
  );
  await sleep(paceMs);

  // Test #11: COD parcel undelivered / RTO -> full invoice credited
  const t11 = await svc.markUndelivered({
    order_id: `DFF-${runTag}-03`,
    parcel_id: "P1",
    condition: "good",
    reason: "Customer refused COD delivery",
  });
  record(
    "T11",
    "COD undelivered credits full invoice (incl. shipping & COD fee)",
    t11.ok && "total_paise" in t11.answer && t11.answer.total_paise === 177300,
    t11.ok && "credit_note_number" in t11.answer
      ? `${t11.answer.credit_note_number} (Total ${t11.answer.total_paise})`
      : `HTTP ${t11.status}`,
  );
  await sleep(paceMs);

  // Test #18: Delivered call on COD parcel
  const t18Ship = await svc.billShipment({
    order_id: `DFF-${runTag}-18`,
    parcel_id: "P1",
    ordered_at: nowIso,
    payment_method: "cod",
    customer: {
      name: "COD Delivered Buyer",
      phone: "9829012351",
      line1: "Vaishali Nagar",
      city: "Jaipur",
      state: "08",
      pincode: "302021",
    },
    carrier: "Delhivery",
    awb: `DLV${runTag}18`,
    lines: [{ line_id: "L1", sku: skuSecondary, qty: 1, unit_price_paise: 49900 }],
    grand_total_paise: 49900,
  });
  await sleep(paceMs);
  const t18Del = await svc.markDelivered(`DFF-${runTag}-18`, "P1");
  record(
    "T18",
    "COD ship + delivered call",
    t18Ship.ok && t18Del.ok && "delivered" in t18Del.answer && t18Del.answer.delivered === true,
    t18Ship.ok ? `${t18Ship.response?.invoice_number} -> delivered=true` : `${t18Ship.status}`,
  );
  await sleep(paceMs);

  // Test #22: Blinkit B2B Purchase Order with company name + GSTIN
  const t22 = await svc.billShipment({
    order_id: `DFF-${runTag}-22`,
    parcel_id: "P1",
    channel: "blinkit",
    channel_order_id: `BLK-PO-${runTag}-1`,
    ordered_at: nowIso,
    customer: {
      name: "Blink Commerce Private Limited",
      gstin: "08AAICB7214N1Z4",
      state: "08",
      pincode: "302022",
    },
    lines: [{ line_id: "L1", sku: skuSecondary, qty: 4, unit_price_paise: 49900 }],
    grand_total_paise: 199600,
  });
  record(
    "T22",
    "Blinkit B2B PO billed to company + GSTIN (BLK series)",
    t22.ok && Boolean(t22.response?.invoice_number.startsWith("BLK/")),
    t22.ok ? `${t22.response?.invoice_number} (${t22.record.buyer_name})` : `${t22.status} ${t22.error?.code}`,
  );

  // Optional Step 2 [LATER] tests (#13, #14, #20, #21)
  if (includeLater) {
    await sleep(paceMs);
    const t20Miss = await svc.billShipment({
      order_id: `DFF-${runTag}-20A`,
      parcel_id: "P1",
      channel: "amazon",
      channel_order_id: `402-${runTag}-20A`,
      ordered_at: nowIso,
      customer: { state: "Rajasthan", pincode: "302001" },
      lines: [{ line_id: "L1", sku: skuPrimary, qty: 1, unit_price_paise: 162500 }],
      grand_total_paise: 162500,
    });
    await sleep(paceMs);
    const amzNum = `IN-${runTag}-1`;
    const t13 = await svc.billShipment({
      order_id: `DFF-${runTag}-13`,
      parcel_id: "P1",
      channel: "amazon",
      channel_order_id: `402-${runTag}-13`,
      channel_invoice_number: amzNum,
      channel_invoice_date: todayIso,
      ordered_at: nowIso,
      customer: { state: "Rajasthan", pincode: "302001" },
      lines: [{ line_id: "L1", sku: skuPrimary, qty: 1, unit_price_paise: 162500 }],
      grand_total_paise: 162500,
    });
    await sleep(paceMs);
    const t20Dup = await svc.billShipment({
      order_id: `DFF-${runTag}-20B`,
      parcel_id: "P1",
      channel: "amazon",
      channel_order_id: `402-${runTag}-20B`,
      channel_invoice_number: amzNum,
      channel_invoice_date: todayIso,
      ordered_at: nowIso,
      customer: { state: "Rajasthan", pincode: "302001" },
      lines: [{ line_id: "L1", sku: skuPrimary, qty: 1, unit_price_paise: 162500 }],
      grand_total_paise: 162500,
    });
    record(
      "T13/T20",
      "[LATER] Amazon self-numbered invoice + missing (422) & duplicate (409 market_bill_used)",
      !t20Miss.ok && t20Miss.status === 422 && t13.ok && t13.response?.invoice_number === amzNum && t20Dup.status === 409 && t20Dup.error?.code === "market_bill_used",
      `missing=${t20Miss.status}, billed=${t13.response?.invoice_number ?? "ERR"}, dup=${t20Dup.status} ${t20Dup.error?.code}`,
    );
    await sleep(paceMs);
    const t14 = await svc.billReturn({
      return_id: `RET-${runTag}-14`,
      order_id: `DFF-${runTag}-13`,
      parcel_id: "P1",
      reason: "Amazon return",
      refund_method: "marketplace",
      lines: [{ line_id: "L1", qty: 1, condition: "good" }],
    });
    record(
      "T14",
      "[LATER] Amazon marketplace return -> AMZC & refund_paise 0",
      t14.ok && Boolean(t14.response?.credit_note_number.startsWith("AMZC/")) && t14.response?.refund_paise === 0,
      t14.ok ? `${t14.response?.credit_note_number} (refund_paise=${t14.response?.refund_paise})` : `${t14.status}`,
    );
    await sleep(paceMs);
    const t21 = await svc.billShipment({
      order_id: `DFF-${runTag}-21`,
      parcel_id: "P1",
      channel: "flipkart",
      channel_order_id: `OD${runTag}21`,
      channel_self_ship: true,
      ordered_at: nowIso,
      customer: { state: "Maharashtra", pincode: "400001" },
      lines: [{ line_id: `FK_${runTag}_1`, sku: skuSecondary, qty: 1, unit_price_paise: 49900 }],
      grand_total_paise: 49900,
    });
    record(
      "T21",
      "[LATER] Flipkart channel_self_ship -> FLK series",
      t21.ok && Boolean(t21.response?.invoice_number.startsWith("FLK/")),
      t21.ok ? `${t21.response?.invoice_number}` : `${t21.status} ${t21.error?.code}`,
    );
  }

  const passed = outcomes.filter((o) => o.ok).length;
  console.log(`\nSummary: ${passed}/${outcomes.length} sequential Invexa Guide v3 checks passed.`);
  if (passed !== outcomes.length) {
    process.exit(1);
  }
}

void main().catch((err) => {
  console.error("Invexa verification runner failed:", err);
  process.exit(1);
});
