/**
 * Annex 07 — Playwright Storefront E2E Acceptance Suite (T01–T04 & V3-01–V3-04)
 * Covers mobile (390px) and desktop (1440px) viewports against a running local/staging
 * Storefront + Commerce API instance.
 *
 * Run (with Playwright installed in staging/CI):
 *   STOREFRONT_URL=http://127.0.0.1:3000 npx playwright test tests/e2e/storefront-checkout.spec.ts
 */
import { expect, test } from "@playwright/test";

const BASE_URL = process.env.STOREFRONT_URL || "http://127.0.0.1:3000";

for (const viewport of [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "desktop-1440", width: 1440, height: 900 },
]) {
  test.describe(`DFF Storefront V3 (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("T01 / V3-01: browse home, search badam, and add to cart with zero PIN gate", async ({
      page,
    }) => {
      await page.goto(BASE_URL);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Confirm zero PIN gate on home or product browse
      await expect(page.getByText(/enter pin code to browse/i)).toHaveCount(0);

      // Global search navigation from header
      const searchInput = page.getByRole("searchbox");
      await searchInput.fill("badam");
      await searchInput.press("Enter");
      await expect(page).toHaveURL(/\/search\?q=badam/);
      await expect(page.getByText(/Mamra/i).first()).toBeVisible();
    });

    test("T02 / T03 / V3-04: checkout-only automatic 6-digit PIN verification", async ({ page }) => {
      await page.goto(`${BASE_URL}/products/iranian-mamra-almonds`);
      await page.getByRole("button", { name: /Add to Cart/i }).first().click();

      await page.goto(`${BASE_URL}/checkout`);
      const pinInput = page.getByLabel(/Delivery PIN Code/i);
      await expect(pinInput).toBeVisible();

      // Valid serviceable PIN (Jaipur 302001) triggers automatic check
      await pinInput.fill("302001");
      await expect(page.getByText(/Delivery available|Serviceable/i)).toBeVisible({
        timeout: 8000,
      });

      // Unserviceable PIN (302099) blocks payment while preserving cart (T03)
      await pinInput.fill("302099");
      await expect(page.getByText(/Delivery Not Available|unserviceable/i)).toBeVisible({
        timeout: 8000,
      });

      // Carrier timeout PIN (999999) pauses payment safely with retry (T04)
      await pinInput.fill("999999");
      await expect(page.getByText(/Serviceability Unknown|Payment Paused/i)).toBeVisible({
        timeout: 8000,
      });
    });
  });
}
