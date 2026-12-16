import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { StaffPrincipal, StaffRole } from "@dff/auth";

/**
 * Signed Staff Realm Authentication & Non-Production Sandbox Header Resolver
 * (V1.3 Sections 11, 12, 19 & Annex 06).
 * - Production strictly requires HMAC-SHA256 signed `x-dff-staff-token`.
 * - Non-production sandbox/dev also accepts `x-dff-staff-role` + `x-dff-staff-mfa` so internal
 *   admin UI and tests can verify server-enforced RBAC + MFA across all 10 staff roles.
 */

const VALID_ROLES = new Set<StaffRole>([
  "owner",
  "manager",
  "catalogue_staff",
  "marketing_staff",
  "accountant",
  "warehouse_staff",
  "dispatch_staff",
  "store_manager",
  "support_staff",
  "technical_maintainer",
]);

interface SignedStaffPayload {
  id: string;
  roles: StaffRole[];
  allowedLocationIds: string[] | "*";
  mfaVerified: boolean;
  exp: number;
}

export function issueSignedStaffToken(
  principal: StaffPrincipal,
  secret: string,
  ttlMs: number = 8 * 60 * 60 * 1000,
  nowMs: number = Date.now(),
): string {
  const payloadObj: SignedStaffPayload = {
    id: principal.id,
    roles: principal.roles,
    allowedLocationIds: principal.allowedLocationIds,
    mfaVerified: principal.mfaVerified,
    exp: nowMs + ttlMs,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payloadObj), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(encodedPayload).digest("hex");
  return `${encodedPayload}.${sig}`;
}

export function verifySignedStaffToken(
  token: string,
  secret: string,
  nowMs: number = Date.now(),
): StaffPrincipal | null {
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = createHmac("sha256", secret).update(encodedPayload).digest("hex");
  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(providedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as SignedStaffPayload;
    if (!parsed || typeof parsed.exp !== "number" || nowMs > parsed.exp) return null;
    const validRoles = (parsed.roles ?? []).filter((r) => VALID_ROLES.has(r));
    if (validRoles.length === 0) return null;
    return {
      id: String(parsed.id || "staff"),
      realm: "staff",
      roles: validRoles,
      allowedLocationIds:
        parsed.allowedLocationIds === "*"
          ? "*"
          : Array.isArray(parsed.allowedLocationIds)
            ? parsed.allowedLocationIds.map(String)
            : [],
      mfaVerified: Boolean(parsed.mfaVerified),
    };
  } catch {
    return null;
  }
}

export function createStaffPrincipalResolver(options?: {
  secret?: string;
  allowSandboxHeaders?: boolean;
}): (req: IncomingMessage) => StaffPrincipal | null {
  const secret = options?.secret ?? "local-dev-staff-token-secret";
  const allowSandbox = options?.allowSandboxHeaders ?? process.env.NODE_ENV !== "production";

  return (req: IncomingMessage): StaffPrincipal | null => {
    const tokenHeader = req.headers["x-dff-staff-token"];
    if (typeof tokenHeader === "string" && tokenHeader.trim()) {
      return verifySignedStaffToken(tokenHeader, secret);
    }

    if (!allowSandbox) return null;

    const rawRole = req.headers["x-dff-staff-role"];
    if (typeof rawRole !== "string" || !rawRole.trim()) return null;
    const roles = rawRole
      .split(",")
      .map((r) => r.trim() as StaffRole)
      .filter((r) => VALID_ROLES.has(r));
    if (roles.length === 0) return null;

    const mfaVerified = String(req.headers["x-dff-staff-mfa"] ?? "true").toLowerCase() === "true";
    const staffId = String(req.headers["x-dff-staff-id"] ?? `staff_${roles[0]}`);
    const locHeader = String(req.headers["x-dff-staff-locations"] ?? "*").trim();
    const allowedLocationIds =
      locHeader === "*"
        ? "*"
        : locHeader
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);

    return {
      id: staffId,
      realm: "staff",
      roles,
      allowedLocationIds,
      mfaVerified,
    };
  };
}
