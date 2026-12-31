/**
 * Isolated Identity Realms & Deny-by-Default RBAC (V1.3 Sections 11, 12, 19)
 */
export type AuthRealm = "customer" | "staff";

export type StaffRole =
  | "owner"
  | "manager"
  | "catalogue_staff"
  | "marketing_staff"
  | "accountant"
  | "warehouse_staff"
  | "dispatch_staff"
  | "store_manager"
  | "support_staff"
  | "technical_maintainer";

export type Permission =
  | "catalogue.read"
  | "catalogue.write"
  | "catalogue.approve_price"
  | "cms.draft"
  | "cms.publish"
  | "promotions.draft"
  | "promotions.approve"
  | "orders.read"
  | "orders.fulfill"
  | "shipping.manage"
  | "shipping.assign"
  | "finance.reconcile"
  | "finance.refund_request"
  | "finance.refund_approve"
  | "support.read_masked"
  | "support.ticket_write"
  | "marketplaces.read"
  | "marketplaces.manage"
  | "settings.technical";

export interface StaffPrincipal {
  id: string;
  realm: "staff";
  roles: StaffRole[];
  allowedLocationIds: string[] | "*";
  mfaVerified: boolean;
}

const ROLE_PERMISSIONS: Record<StaffRole, ReadonlyArray<Permission>> = {
  owner: [
    "catalogue.read",
    "catalogue.write",
    "catalogue.approve_price",
    "cms.draft",
    "cms.publish",
    "promotions.draft",
    "promotions.approve",
    "orders.read",
    "orders.fulfill",
    "shipping.manage",
    "shipping.assign",
    "finance.reconcile",
    "finance.refund_request",
    "finance.refund_approve",
    "support.read_masked",
    "support.ticket_write",
    "marketplaces.read",
    "marketplaces.manage",
  ],
  manager: [
    "catalogue.read",
    "catalogue.write",
    "cms.draft",
    "cms.publish",
    "promotions.draft",
    "promotions.approve",
    "orders.read",
    "shipping.manage",
    "shipping.assign",
    "support.read_masked",
    "support.ticket_write",
    "marketplaces.read",
    "marketplaces.manage",
  ],
  catalogue_staff: ["catalogue.read", "catalogue.write", "marketplaces.read", "marketplaces.manage"],
  marketing_staff: ["catalogue.read", "cms.draft", "promotions.draft", "marketplaces.read"],
  accountant: ["orders.read", "finance.reconcile", "finance.refund_request", "marketplaces.read"],
  warehouse_staff: ["orders.read", "orders.fulfill", "marketplaces.read"],
  dispatch_staff: ["orders.read", "shipping.assign", "marketplaces.read"],
  store_manager: ["catalogue.read", "orders.read", "orders.fulfill", "marketplaces.read"],
  support_staff: ["orders.read", "support.read_masked", "support.ticket_write", "marketplaces.read"],
  technical_maintainer: ["settings.technical"],
};

const PRIVILEGED_ROLES = new Set<StaffRole>([
  "owner",
  "manager",
  "accountant",
  "technical_maintainer",
]);

export function requiresMfa(roles: StaffRole[]): boolean {
  return roles.some((role) => PRIVILEGED_ROLES.has(role));
}

export function hasPermission(
  principal: StaffPrincipal,
  permission: Permission,
  locationId?: string,
): boolean {
  if (principal.realm !== "staff") {
    return false;
  }

  if (requiresMfa(principal.roles) && !principal.mfaVerified) {
    return false;
  }

  const allowedByRole = principal.roles.some((role) =>
    ROLE_PERMISSIONS[role].includes(permission),
  );
  if (!allowedByRole) {
    return false;
  }

  if (locationId && principal.allowedLocationIds !== "*") {
    return principal.allowedLocationIds.includes(locationId);
  }

  return true;
}
