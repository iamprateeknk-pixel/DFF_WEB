import { describe, expect, it } from "vitest";
import { hasPermission, type StaffPrincipal } from "./index.js";

describe("@dff/auth RBAC & location isolation", () => {
  it("denies technical_maintainer implicit business/finance access", () => {
    const tech: StaffPrincipal = {
      id: "staff_tech_1",
      realm: "staff",
      roles: ["technical_maintainer"],
      allowedLocationIds: "*",
      mfaVerified: true,
    };

    expect(hasPermission(tech, "settings.technical")).toBe(true);
    expect(hasPermission(tech, "finance.refund_approve")).toBe(false);
    expect(hasPermission(tech, "orders.read")).toBe(false);
  });

  it("enforces MFA for privileged roles", () => {
    const unverifiedOwner: StaffPrincipal = {
      id: "staff_owner_1",
      realm: "staff",
      roles: ["owner"],
      allowedLocationIds: "*",
      mfaVerified: false,
    };

    expect(hasPermission(unverifiedOwner, "finance.refund_approve")).toBe(false);
  });

  it("enforces branch/location isolation for store managers", () => {
    const jaipurManager: StaffPrincipal = {
      id: "staff_jpr_1",
      realm: "staff",
      roles: ["store_manager"],
      allowedLocationIds: ["loc_jaipur_1"],
      mfaVerified: false,
    };

    expect(hasPermission(jaipurManager, "orders.fulfill", "loc_jaipur_1")).toBe(true);
    expect(hasPermission(jaipurManager, "orders.fulfill", "loc_jodhpur_1")).toBe(false);
  });
});
