import { describe, expect, it } from "vitest";
import { hasPermission } from "@dff/auth";
import { filterAdminCommands } from "./admin-search";
import { toStaffPrincipal } from "./admin-api";

describe("Admin Global Search (Ctrl+K) & UI RBAC/MFA Matrix", () => {
  it("finds workspaces and SKUs by keyword", () => {
    expect(filterAdminCommands("shiprocket").some((i) => i.workspace === "shipping")).toBe(true);
    expect(filterAdminCommands("credit note").some((i) => i.workspace === "finance")).toBe(true);
    expect(filterAdminCommands("badam").some((i) => i.id === "sku_mamra")).toBe(true);
    expect(filterAdminCommands("blinkit").some((i) => i.workspace === "marketplaces")).toBe(true);
    expect(filterAdminCommands("amazon").some((i) => i.workspace === "marketplaces")).toBe(true);
    expect(filterAdminCommands("zepto").some((i) => i.workspace === "marketplaces")).toBe(true);
  });

  it("enforces MFA for privileged roles and isolates technical_maintainer from business data (Sec 12)", () => {
    const ownerNoMfa = toStaffPrincipal({
      staffId: "staff_owner",
      role: "owner",
      mfaVerified: false,
      locationScope: "*",
    });
    expect(hasPermission(ownerNoMfa, "shipping.manage")).toBe(false);

    const techMfa = toStaffPrincipal({
      staffId: "staff_tech",
      role: "technical_maintainer",
      mfaVerified: true,
      locationScope: "*",
    });
    expect(hasPermission(techMfa, "settings.technical")).toBe(true);
    expect(hasPermission(techMfa, "orders.read")).toBe(false);
  });
});
