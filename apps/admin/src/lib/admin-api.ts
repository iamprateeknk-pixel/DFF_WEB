import type { StaffPrincipal, StaffRole } from "@dff/auth";

export interface AdminStaffSession {
  staffId: string;
  role: StaffRole;
  mfaVerified: boolean;
  locationScope: "*" | "loc_jaipur_hq" | "loc_jodhpur_s1";
}

export const DEFAULT_ADMIN_SESSION: AdminStaffSession = {
  staffId: "staff_owner_hq",
  role: "owner",
  mfaVerified: true,
  locationScope: "*",
};

export function toStaffPrincipal(session: AdminStaffSession): StaffPrincipal {
  return {
    id: session.staffId,
    realm: "staff",
    roles: [session.role],
    allowedLocationIds: session.locationScope === "*" ? "*" : [session.locationScope],
    mfaVerified: session.mfaVerified,
  };
}

export function getAdminApiBaseUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_URL;
  if (envUrl && envUrl.trim()) return envUrl.trim();
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost")
  ) {
    return `http://${window.location.hostname}:9000`;
  }
  return "http://localhost:9000";
}

export async function adminFetch<T>(
  path: string,
  session: AdminStaffSession,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${getAdminApiBaseUrl()}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-dff-staff-id": session.staffId,
        "x-dff-staff-role": session.role,
        "x-dff-staff-mfa": session.mfaVerified ? "true" : "false",
        "x-dff-staff-locations": session.locationScope,
        ...(init?.headers ?? {}),
      },
    });
    const body = (await res.json().catch(() => ({}))) as T & {
      message?: string;
      code?: string;
      error?: { code?: string; message?: string };
    };
    if (!res.ok) {
      const errCode = body.error?.code ?? body.code;
      const errMsg = body.error?.message ?? body.message;
      return {
        ok: false,
        status: res.status,
        message: errMsg ? (errCode ? `[${errCode}] ${errMsg}` : errMsg) : (errCode ?? `HTTP ${res.status}`),
      };
    }
    return { ok: true, data: body };
  } catch {
    return { ok: false, status: 0, message: "Commerce API offline locally — using fallback state." };
  } finally {
    clearTimeout(timer);
  }
}
