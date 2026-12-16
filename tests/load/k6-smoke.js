/**
 * Annex 07 — k6 Load & Latency Smoke Suite (Non-Production Staging / Local Only)
 * Exercises read-heavy catalogue/search and checkout quote endpoints without hitting
 * live payment gateways or mutating real orders.
 *
 * Run:
 *   BASE_URL=http://127.0.0.1:9000 k6 run tests/load/k6-smoke.js
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "15s", target: 10 },
    { duration: "30s", target: 25 },
    { duration: "10s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500", "p(99)<1200"],
  },
};

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:9000";

export default function () {
  // 1. Public catalogue browse (zero PIN gate — T01)
  const prodRes = http.get(`${BASE_URL}/v1/products`);
  check(prodRes, {
    "products 200": (r) => r.status === 200,
    "products json": (r) => r.body && r.body.includes("iranian-mamra-almonds"),
  });

  // 2. Bilingual Hindi/Hinglish alias search
  const searchRes = http.get(`${BASE_URL}/v1/search?q=badam`);
  check(searchRes, {
    "search 200": (r) => r.status === 200,
    "search finds mamra": (r) => r.body && r.body.includes("Mamra"),
  });

  // 3. Checkout automatic PIN serviceability quote (T02 — no live Razorpay call)
  const quotePayload = JSON.stringify({
    pin_code: "302001",
    destination_state: "Rajasthan",
    payment_method: "prepaid",
    lines: [{ variant_id: "var_mamra_500", quantity: 1 }],
  });
  const quoteRes = http.post(`${BASE_URL}/v1/checkout/quote`, quotePayload, {
    headers: { "Content-Type": "application/json" },
  });
  check(quoteRes, {
    "quote 200": (r) => r.status === 200,
    "quote serviceable": (r) => r.body && r.body.includes("serviceable"),
  });

  sleep(0.5);
}
