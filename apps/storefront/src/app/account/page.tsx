"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  Bell,
  FileText,
  Heart,
  Link2,
  LogOut,
  MapPin,
  Package,
  Printer,
  Shield,
  Ticket,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { dffColors } from "@dff/design-tokens";
import { formatPaiseToInr } from "@dff/validation";
import { StorefrontShell } from "@/components/StorefrontShell";
import { CUSTOMER_SESSION_KEY, useCart } from "@/components/CartContext";
import { getApiBaseUrl } from "@/lib/collections";
import { SYNTHETIC_PRODUCTS } from "@/lib/catalogue";

interface StoredSession {
  token: string;
  customer_id: string;
  verified_mobile: string | null;
  verified_email: string | null;
}

interface AccountProfilePayload {
  customer: {
    customer_id: string;
    verified_mobile: string | null;
    verified_email: string | null;
    addresses: Array<{
      id: string;
      recipient_name: string;
      phone: string;
      pin_code: string;
      city: string;
      state: string;
      line1: string;
      is_default: boolean;
    }>;
    wishlist_variant_ids: string[];
    consent: { whatsapp: boolean; sms: boolean; email: boolean; updated_at: string };
    privacy_requests: Array<{
      id: string;
      request_type: string;
      status: string;
      note: string;
      created_at: string;
    }>;
  };
  orders: Array<{
    order_id: string;
    payment_method: string;
    payment_status: string;
    amount_paise: number;
    tracking_token: string;
    created_at: string;
  }>;
  invoices: Array<{
    id: string;
    invoice_number: string;
    order_id: string;
    issued_at: string;
    snapshot: {
      supply_type: string;
      taxable_total_paise: number;
      tax_total_paise: number;
      cgst_total_paise?: number;
      sgst_total_paise?: number;
      igst_total_paise?: number;
      grand_total_paise: number;
    };
  }>;
  loyalty: {
    source?: "invexa" | "local";
    balance_points: number;
    invexa?: {
      points_on: boolean;
      balance: number;
      point_value_paise: number;
      balance_value_paise: number;
      min_points: number;
      max_share_bps: number;
      usable_points: number;
      expiring: { points: number; on: string } | null;
    } | null;
    entries: Array<{
      id: string;
      type: string;
      delta_points: number;
      reference_key: string;
      created_at: string;
    }>;
  };
  tickets: Array<{
    ticket_id: string;
    order_id: string;
    category: string;
    status: string;
    subject: string;
    resolution_note?: string | null;
  }>;
}

export default function AccountPage() {
  const { wishlistVariantIds, toggleWishlist, updateQuantity, openDrawer } = useCart();
  const [session, setSession] = useState<StoredSession | null>(null);
  const [profileData, setProfileData] = useState<AccountProfilePayload | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<
    AccountProfilePayload["invoices"][number] | null
  >(null);

  // OTP Login state
  const [loginChannel, setLoginChannel] = useState<"mobile" | "email">("mobile");
  const [loginTarget, setLoginTarget] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState("");
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Secondary identity link state (T10)
  const [linkTarget, setLinkTarget] = useState("");
  const [linkChallengeId, setLinkChallengeId] = useState<string | null>(null);
  const [linkOtp, setLinkOtp] = useState("");
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  // New Address state
  const [addrName, setAddrName] = useState("");
  const [addrPin, setAddrPin] = useState("");
  const [addrCity, setAddrCity] = useState("Jaipur");
  const [addrLine, setAddrLine] = useState("");

  // Support ticket state
  const [ticketOrder, setTicketOrder] = useState("");
  const [ticketCat, setTicketCat] = useState("delivery_delay");
  const [ticketSubject, setTicketSubject] = useState("");

  const loadProfile = useCallback(async (tok: string) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/v1/account/profile`, {
        headers: { "x-dff-customer-session": tok },
      });
      if (!res.ok) return;
      const body = (await res.json()) as AccountProfilePayload;
      setProfileData(body);
    } catch {
      // Offline mode
    }
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CUSTOMER_SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredSession;
        if (parsed && parsed.token) {
          setSession(parsed);
          void loadProfile(parsed.token);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [loadProfile]);

  const handleRequestOtp = async () => {
    setAuthNotice(null);
    if (!loginTarget.trim()) {
      setAuthNotice("Enter your 10-digit mobile number or email.");
      return;
    }
    try {
      const res = await fetch(`${getApiBaseUrl()}/v1/auth/otp/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: loginChannel, target: loginTarget.trim() }),
      });
      const data = (await res.json()) as {
        challenge_id?: string;
        sandbox_otp_preview?: string;
        message?: string;
      };
      if (!res.ok || !data.challenge_id) {
        setAuthNotice(data.message ?? "Wait 60s before requesting another OTP.");
        return;
      }
      setChallengeId(data.challenge_id);
      if (data.sandbox_otp_preview) {
        setOtpInput(data.sandbox_otp_preview);
        setAuthNotice(`Sandbox OTP auto-filled (${data.sandbox_otp_preview}) — click Verify Sign-In.`);
      } else {
        setAuthNotice("Single-use 3-minute OTP sent.");
      }
    } catch {
      setAuthNotice("Commerce API is unreachable right now.");
    }
  };

  const handleVerifyOtp = async () => {
    if (!challengeId || !otpInput.trim()) return;
    try {
      const res = await fetch(`${getApiBaseUrl()}/v1/auth/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challenge_id: challengeId, otp: otpInput.trim() }),
      });
      const data = (await res.json()) as {
        customer_session_token?: string;
        customer_session_id?: string;
        customer?: {
          customer_id: string;
          verified_mobile: string | null;
          verified_email: string | null;
        };
        message?: string;
      };
      if (!res.ok || !data.customer_session_token) {
        setAuthNotice(data.message ?? "OTP verification failed.");
        return;
      }
      const nextSession: StoredSession = {
        token: data.customer_session_token,
        customer_id: data.customer?.customer_id ?? data.customer_session_id ?? "cust_verified",
        verified_mobile: data.customer?.verified_mobile ?? null,
        verified_email: data.customer?.verified_email ?? null,
      };
      setSession(nextSession);
      setChallengeId(null);
      setOtpInput("");
      try {
        window.localStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify(nextSession));
      } catch {
        // Ignore
      }
      void loadProfile(nextSession.token);
    } catch {
      setAuthNotice("Unable to verify OTP.");
    }
  };

  const handleLogout = async () => {
    if (session) {
      await fetch(`${getApiBaseUrl()}/v1/auth/logout`, {
        method: "POST",
        headers: { "x-dff-customer-session": session.token },
      }).catch(() => undefined);
    }
    try {
      window.localStorage.removeItem(CUSTOMER_SESSION_KEY);
    } catch {
      // Ignore
    }
    setSession(null);
    setProfileData(null);
  };

  const handleRequestLinkOtp = async () => {
    setLinkNotice(null);
    if (!linkTarget.trim()) return;
    const channel = linkTarget.includes("@") ? "email" : "mobile";
    const res = await fetch(`${getApiBaseUrl()}/v1/auth/otp/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target: linkTarget.trim() }),
    });
    const data = (await res.json()) as {
      challenge_id?: string;
      sandbox_otp_preview?: string;
      message?: string;
    };
    if (!res.ok || !data.challenge_id) {
      setLinkNotice(data.message ?? "Cooldown active.");
      return;
    }
    setLinkChallengeId(data.challenge_id);
    if (data.sandbox_otp_preview) {
      setLinkOtp(data.sandbox_otp_preview);
      setLinkNotice(`Secondary OTP ready (${data.sandbox_otp_preview}) — click Confirm Link.`);
    }
  };

  const handleConfirmLinkIdentity = async () => {
    if (!session || !linkChallengeId) return;
    const res = await fetch(`${getApiBaseUrl()}/v1/account/link-identity`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-customer-session": session.token,
      },
      body: JSON.stringify({ challenge_id: linkChallengeId, otp: linkOtp }),
    });
    const body = (await res.json()) as { message?: string };
    if (!res.ok) {
      setLinkNotice(body.message ?? "Identity collision or invalid OTP.");
      return;
    }
    setLinkChallengeId(null);
    setLinkTarget("");
    setLinkOtp("");
    setLinkNotice("Secondary identity verified & linked safely.");
    void loadProfile(session.token);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    await fetch(`${getApiBaseUrl()}/v1/account/addresses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-customer-session": session.token,
      },
      body: JSON.stringify({
        recipient_name: addrName,
        pin_code: addrPin,
        city: addrCity,
        state: "Rajasthan",
        line1: addrLine,
        is_default: true,
      }),
    });
    setAddrName("");
    setAddrPin("");
    setAddrLine("");
    void loadProfile(session.token);
  };

  const handleToggleConsent = async (
    field: "whatsapp" | "sms" | "email",
    nextVal: boolean,
  ) => {
    if (!session) return;
    await fetch(`${getApiBaseUrl()}/v1/account/consent`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-dff-customer-session": session.token,
      },
      body: JSON.stringify({ [field]: nextVal }),
    });
    void loadProfile(session.token);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !ticketSubject.trim()) return;
    await fetch(`${getApiBaseUrl()}/v1/account/tickets`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-customer-session": session.token,
      },
      body: JSON.stringify({
        order_id: ticketOrder.trim() || "GENERAL",
        category: ticketCat,
        subject: ticketSubject.trim(),
      }),
    });
    setTicketSubject("");
    void loadProfile(session.token);
  };

  const handlePrivacyRequest = async (type: "data_export" | "delete_personal_data") => {
    if (!session) return;
    await fetch(`${getApiBaseUrl()}/v1/account/privacy-requests`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-dff-customer-session": session.token,
      },
      body: JSON.stringify({ request_type: type }),
    });
    void loadProfile(session.token);
  };

  const wishlistItems = SYNTHETIC_PRODUCTS.flatMap((p) =>
    p.variants
      .filter((v) => wishlistVariantIds.includes(v.id))
      .map((v) => ({ product: p, variant: v })),
  );

  return (
    <StorefrontShell>
      <main style={{ maxWidth: "1160px", margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "8px" }}>
          <h1 style={{ margin: 0, fontSize: "1.625rem" }}>My Account &amp; Self-Service</h1>
          {session && (
            <button
              type="button"
              onClick={handleLogout}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                minHeight: "38px",
                padding: "0 14px",
                borderRadius: "6px",
                border: `1px solid ${dffColors.border}`,
                backgroundColor: dffColors.white,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <LogOut size={14} /> Revoke Session &amp; Sign Out
            </button>
          )}
        </div>
        <p style={{ margin: "0 0 24px", fontSize: "0.875rem", color: dffColors.mutedText }}>
          Passwordless mobile/email OTP sign-in, verified identity linking, orders &amp; GST
          invoices, loyalty ledger, wishlist, support tickets, and DPDP privacy controls (V1.3 Sec
          04 &amp; 11).
        </p>

        {/* Sign-In Panel when unauthenticated */}
        {!session ? (
          <section
            style={{
              backgroundColor: dffColors.white,
              border: `1px solid ${dffColors.border}`,
              borderRadius: "8px",
              padding: "24px",
              marginBottom: "24px",
              maxWidth: "540px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "10px" }}>
              <Shield size={18} color={dffColors.brandNavy} /> Sign In with Single-Use OTP
            </div>
            <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
              <button
                type="button"
                onClick={() => setLoginChannel("mobile")}
                style={{
                  flex: 1,
                  minHeight: "38px",
                  borderRadius: "6px",
                  border: loginChannel === "mobile" ? `2px solid ${dffColors.brandNavy}` : `1px solid ${dffColors.border}`,
                  backgroundColor: loginChannel === "mobile" ? dffColors.champagne : dffColors.white,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Mobile OTP (MSG91)
              </button>
              <button
                type="button"
                onClick={() => setLoginChannel("email")}
                style={{
                  flex: 1,
                  minHeight: "38px",
                  borderRadius: "6px",
                  border: loginChannel === "email" ? `2px solid ${dffColors.brandNavy}` : `1px solid ${dffColors.border}`,
                  backgroundColor: loginChannel === "email" ? dffColors.champagne : dffColors.white,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Email OTP
              </button>
            </div>

            <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
              <input
                value={loginTarget}
                onChange={(e) => setLoginTarget(e.target.value)}
                placeholder={loginChannel === "mobile" ? "9829012345" : "you@example.com"}
                style={{ flex: 1, minHeight: "42px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
              />
              <button
                type="button"
                onClick={handleRequestOtp}
                style={{ minHeight: "42px", padding: "0 16px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontWeight: 600, cursor: "pointer" }}
              >
                Request OTP
              </button>
            </div>

            {challengeId && (
              <div style={{ display: "flex", gap: "8px", marginBottom: "10px" }}>
                <input
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit OTP"
                  style={{ flex: 1, minHeight: "42px", padding: "6px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}` }}
                />
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  style={{ minHeight: "42px", padding: "0 16px", borderRadius: "6px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontWeight: 700, cursor: "pointer" }}
                >
                  Verify Sign-In
                </button>
              </div>
            )}

            {authNotice && (
              <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.deepNavy }}>{authNotice}</p>
            )}
          </section>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(330px, 1fr))", gap: "18px", marginBottom: "24px" }}>
            {/* 1. Verified Identity & Secondary Linking (T10) */}
            <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
                <Link2 size={18} color={dffColors.brandNavy} /> Verified Identity ({session.customer_id})
              </div>
              <div style={{ fontSize: "0.8125rem", color: dffColors.deepNavy, marginBottom: "12px" }}>
                <div>Mobile: <strong>{profileData?.customer.verified_mobile ?? session.verified_mobile ?? "Not linked"}</strong></div>
                <div>Email: <strong>{profileData?.customer.verified_email ?? session.verified_email ?? "Not linked"}</strong></div>
              </div>
              <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
                <input
                  value={linkTarget}
                  onChange={(e) => setLinkTarget(e.target.value)}
                  placeholder="Link secondary mobile or email"
                  style={{ flex: 1, minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}
                />
                <button type="button" onClick={handleRequestLinkOtp} style={{ minHeight: "36px", padding: "0 10px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>
                  Verify New
                </button>
              </div>
              {linkChallengeId && (
                <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
                  <input
                    value={linkOtp}
                    onChange={(e) => setLinkOtp(e.target.value)}
                    placeholder="6-digit OTP"
                    style={{ flex: 1, minHeight: "36px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}
                  />
                  <button type="button" onClick={handleConfirmLinkIdentity} style={{ minHeight: "36px", padding: "0 10px", borderRadius: "6px", border: "none", backgroundColor: dffColors.sage, color: dffColors.white, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>
                    Confirm Link
                  </button>
                </div>
              )}
              {linkNotice && <div style={{ fontSize: "0.75rem", color: dffColors.deepNavy }}>{linkNotice}</div>}
            </section>

            {/* 2. Orders & Immutable GST Invoices */}
            <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
                <Package size={18} color={dffColors.brandNavy} /> Orders &amp; GST Invoices ({profileData?.orders.length ?? 0})
              </div>
              {!profileData || profileData.orders.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.8125rem", color: dffColors.mutedText }}>
                  No verified orders on this account yet. Complete an order at{" "}
                  <Link href="/checkout" style={{ textDecoration: "underline" }}>/checkout</Link> while signed in.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                  {profileData.orders.map((ord) => {
                    const inv = profileData.invoices.find((i) => i.order_id === ord.order_id);
                    return (
                      <div key={ord.order_id} style={{ padding: "10px", borderRadius: "6px", backgroundColor: dffColors.ivory, border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
                          <span>{ord.order_id}</span>
                          <span>{formatPaiseToInr(ord.amount_paise)}</span>
                        </div>
                        <div style={{ color: dffColors.mutedText }}>
                          {ord.payment_method.toUpperCase()} • {ord.payment_status}
                        </div>
                        {inv ? (
                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "6px" }}>
                            <span style={{ color: dffColors.sage, fontWeight: 600 }}>
                              <FileText size={12} style={{ verticalAlign: "middle" }} /> GST Invoice:{" "}
                              <code>{inv.invoice_number}</code> (Tax: {formatPaiseToInr(inv.snapshot.tax_total_paise)})
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedInvoice(inv)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                minHeight: "30px",
                                padding: "0 10px",
                                borderRadius: "6px",
                                border: `1px solid ${dffColors.brandNavy}`,
                                backgroundColor: dffColors.white,
                                color: dffColors.brandNavy,
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              <Printer size={12} /> View / Print GST Invoice
                            </button>
                          </div>
                        ) : (
                          <div style={{ marginTop: "6px", fontSize: "0.75rem", color: dffColors.mutedText }}>
                            Order Summary only — GST Tax Invoice will appear here once packed &amp; billed by Invexa One.
                          </div>
                        )}
                        <div style={{ marginTop: "6px" }}>
                          <Link
                            href={`/track?token=${encodeURIComponent(ord.tracking_token)}`}
                            style={{ display: "inline-flex", alignItems: "center", gap: "4px", fontWeight: 600, textDecoration: "underline" }}
                          >
                            <Truck size={12} /> Branded Parcel Timeline
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. Unified Loyalty Points Ledger (Invexa One Store + Website Real-Time Balance — Guide v3 Sec 7) */}
            <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px", flexWrap: "wrap" }}>
                <Award size={18} color={dffColors.brandGold} /> Reward Points Balance:{" "}
                <span>{profileData?.loyalty.balance_points ?? 0} pts</span>
                {profileData?.loyalty.invexa && (
                  <span style={{ fontSize: "0.75rem", padding: "2px 8px", borderRadius: "999px", backgroundColor: "#EEF5EF", color: dffColors.sage }}>
                    Worth {formatPaiseToInr(profileData.loyalty.invexa.balance_value_paise)} • Store + Web Live
                  </span>
                )}
              </div>
              <p style={{ margin: "0 0 8px", fontSize: "0.8125rem", color: dffColors.mutedText }}>
                {profileData?.loyalty.source === "invexa"
                  ? "One unified balance powered by Invexa One — points earned at any of our 6 Jaipur/Jodhpur stores can be redeemed here immediately (and vice versa)."
                  : "Append-only earn, redeem, and return-reversal ledger linked to verified orders."}
              </p>
              {profileData?.loyalty.invexa?.expiring && (
                <div style={{ marginBottom: "8px", padding: "6px 10px", borderRadius: "6px", backgroundColor: "#FFFBEB", border: "1px solid #F59E0B", color: "#92400E", fontSize: "0.75rem", fontWeight: 600 }}>
                  Expiring soon: {profileData.loyalty.invexa.expiring.points} pts on {profileData.loyalty.invexa.expiring.on}
                </div>
              )}
              {profileData && profileData.loyalty.entries.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "0.8125rem" }}>
                  {profileData.loyalty.entries.map((e) => (
                    <li key={e.id}>
                      <strong>{e.delta_points > 0 ? `+${e.delta_points}` : e.delta_points} pts</strong> ({e.type}) —{" "}
                      <code>{e.reference_key}</code>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 4. Saved Delivery Addresses */}
            <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
                <MapPin size={18} color={dffColors.brandNavy} /> Saved Addresses ({profileData?.customer.addresses.length ?? 0})
              </div>
              {profileData?.customer.addresses.map((a) => (
                <div key={a.id} style={{ fontSize: "0.8125rem", padding: "8px", borderRadius: "6px", backgroundColor: dffColors.ivory, marginBottom: "8px" }}>
                  <strong>{a.recipient_name}</strong> — {a.line1}, {a.city} ({a.pin_code})
                </div>
              ))}
              <form onSubmit={handleSaveAddress} style={{ display: "grid", gap: "6px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 100px", gap: "6px" }}>
                  <input required value={addrName} onChange={(e) => setAddrName(e.target.value)} placeholder="Recipient Name" style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
                  <input required value={addrPin} onChange={(e) => setAddrPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="PIN 302001" style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", gap: "6px" }}>
                  <input required value={addrCity} onChange={(e) => setAddrCity(e.target.value)} placeholder="City" style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
                  <input required value={addrLine} onChange={(e) => setAddrLine(e.target.value)} placeholder="House / Street" style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
                </div>
                <button type="submit" style={{ minHeight: "36px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer" }}>
                  Save Address
                </button>
              </form>
            </section>

            {/* 5. Order-Linked Support Tickets */}
            <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
                <Ticket size={18} color={dffColors.brandNavy} /> Support Tickets ({profileData?.tickets.length ?? 0})
              </div>
              {profileData?.tickets.map((t) => (
                <div key={t.ticket_id} style={{ fontSize: "0.8125rem", padding: "8px", borderRadius: "6px", backgroundColor: dffColors.ivory, marginBottom: "8px" }}>
                  <strong>{t.ticket_id}</strong> ({t.status}) — {t.subject}
                </div>
              ))}
              <form onSubmit={handleCreateTicket} style={{ display: "grid", gap: "6px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                  <input value={ticketOrder} onChange={(e) => setTicketOrder(e.target.value)} placeholder="Order ID (optional)" style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
                  <select value={ticketCat} onChange={(e) => setTicketCat(e.target.value)} style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }}>
                    <option value="delivery_delay">Delivery Delay</option>
                    <option value="damaged_pack">Damaged Pack</option>
                    <option value="refund">Refund Query</option>
                    <option value="general">General</option>
                  </select>
                </div>
                <input required value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} placeholder="Describe how we can help..." style={{ minHeight: "34px", padding: "4px 8px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, fontSize: "0.8125rem" }} />
                <button type="submit" style={{ minHeight: "36px", borderRadius: "6px", border: "none", backgroundColor: dffColors.brandNavy, color: dffColors.white, fontSize: "0.8125rem", fontWeight: 600, cursor: "pointer" }}>
                  Open Support Ticket
                </button>
              </form>
            </section>

            {/* 6. Consent & DPDP Privacy Controls */}
            <section style={{ backgroundColor: dffColors.white, border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "8px" }}>
                <Bell size={18} color={dffColors.sage} /> Consent &amp; DPDP Privacy Requests
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "0.8125rem", marginBottom: "12px" }}>
                {(["whatsapp", "sms", "email"] as const).map((ch) => (
                  <label key={ch} style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(profileData?.customer.consent[ch])}
                      onChange={(e) => void handleToggleConsent(ch, e.target.checked)}
                    />
                    Promotional {ch.toUpperCase()} updates (never prechecked)
                  </label>
                ))}
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => void handlePrivacyRequest("data_export")}
                  style={{ minHeight: "34px", padding: "4px 10px", borderRadius: "6px", border: `1px solid ${dffColors.border}`, backgroundColor: dffColors.ivory, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                >
                  Request Data Export
                </button>
                <button
                  type="button"
                  onClick={() => void handlePrivacyRequest("delete_personal_data")}
                  style={{ display: "inline-flex", alignItems: "center", gap: "4px", minHeight: "34px", padding: "4px 10px", borderRadius: "6px", border: "1px solid #DC2626", backgroundColor: "#FEF2F2", color: "#991B1B", fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}
                >
                  <Trash2 size={12} /> Request Personal Data Erasure
                </button>
              </div>
              {profileData?.customer.privacy_requests.map((pr) => (
                <div key={pr.id} style={{ marginTop: "8px", fontSize: "0.75rem", color: dffColors.mutedText }}>
                  <strong>{pr.id}:</strong> {pr.note}
                </div>
              ))}
            </section>
          </div>
        )}

        {/* Saved Wishlist Packs (Works for both guest & signed-in shoppers) */}
        <section
          style={{
            backgroundColor: dffColors.white,
            border: `1px solid ${dffColors.border}`,
            borderRadius: "8px",
            padding: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, marginBottom: "10px" }}>
            <Heart size={18} color={dffColors.brandNavy} /> Saved Wishlist Packs ({wishlistItems.length})
          </div>
          {wishlistItems.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.875rem", color: dffColors.mutedText }}>
              No packs saved in your wishlist yet. Click &ldquo;Save&rdquo; on any product page or
              &ldquo;Save for Later&rdquo; in your cart.
            </p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "12px" }}>
              {wishlistItems.map(({ product, variant }) => (
                <div
                  key={variant.id}
                  style={{
                    padding: "12px",
                    borderRadius: "6px",
                    backgroundColor: dffColors.ivory,
                    border: `1px solid ${dffColors.border}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div>
                    <Link href={`/products/${product.slug}`} style={{ fontWeight: 700 }}>
                      {product.name} ({variant.label})
                    </Link>
                    <div style={{ fontSize: "0.8125rem", color: dffColors.mutedText }}>
                      {formatPaiseToInr(variant.pricePaise)} • SKU {variant.sku}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      disabled={variant.availableQty <= 0}
                      onClick={() => {
                        updateQuantity(
                          {
                            productId: product.id,
                            productSlug: product.slug,
                            productName: product.name,
                            variantId: variant.id,
                            sku: variant.sku,
                            packLabel: variant.label,
                            netWeightG: variant.netWeightG,
                            grossWeightG: variant.grossWeightG,
                            mrpPaise: variant.mrpPaise,
                            unitPricePaise: variant.pricePaise,
                          },
                          1,
                        );
                        toggleWishlist(variant.id);
                        openDrawer();
                      }}
                      style={{
                        flex: 1,
                        minHeight: "36px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: dffColors.brandNavy,
                        color: dffColors.white,
                        fontSize: "0.8125rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Move to Cart
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWishlist(variant.id)}
                      style={{
                        minHeight: "36px",
                        padding: "0 10px",
                        borderRadius: "6px",
                        border: `1px solid ${dffColors.border}`,
                        backgroundColor: dffColors.white,
                        fontSize: "0.8125rem",
                        cursor: "pointer",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Printable GST Tax Invoice Modal (V1.3 Sec 07) */}
        {selectedInvoice && (() => {
          const snap = selectedInvoice.snapshot;
          const isIntra = snap.supply_type.toLowerCase().includes("intra");
          const cgstPaise =
            snap.cgst_total_paise ?? (isIntra ? Math.floor(snap.tax_total_paise / 2) : 0);
          const sgstPaise =
            snap.sgst_total_paise ?? (isIntra ? snap.tax_total_paise - cgstPaise : 0);
          const igstPaise = snap.igst_total_paise ?? (isIntra ? 0 : snap.tax_total_paise);
          const issuedIst = new Date(selectedInvoice.issued_at).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "short",
          });
          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="gst-invoice-modal-title"
              style={{
                position: "fixed",
                inset: 0,
                backgroundColor: "rgba(15, 23, 42, 0.55)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "16px",
                zIndex: 100,
              }}
            >
              <div
                style={{
                  backgroundColor: dffColors.white,
                  borderRadius: "10px",
                  border: `1px solid ${dffColors.border}`,
                  maxWidth: "600px",
                  width: "100%",
                  padding: "24px",
                  boxShadow: "0 20px 50px rgba(15,23,42,0.2)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", borderBottom: `1px solid ${dffColors.border}`, paddingBottom: "12px", marginBottom: "16px" }}>
                  <div>
                    <h2 id="gst-invoice-modal-title" style={{ margin: 0, fontSize: "1.125rem", color: dffColors.brandNavy }}>
                      Tax Invoice (GST) — Dry Fruit Farm
                    </h2>
                    <div style={{ fontSize: "0.75rem", color: dffColors.mutedText, marginTop: "2px" }}>
                      Chirasvi Retail Pvt. Ltd. • Jaipur, Rajasthan (Place of Supply: Rajasthan / India)
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Close GST invoice modal"
                    onClick={() => setSelectedInvoice(null)}
                    style={{
                      minWidth: "34px",
                      minHeight: "34px",
                      borderRadius: "6px",
                      border: `1px solid ${dffColors.border}`,
                      backgroundColor: dffColors.ivory,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", fontSize: "0.8125rem", marginBottom: "16px" }}>
                  <div>
                    <div style={{ color: dffColors.mutedText }}>Invoice Number</div>
                    <strong><code>{selectedInvoice.invoice_number}</code></strong>
                  </div>
                  <div>
                    <div style={{ color: dffColors.mutedText }}>Order Reference</div>
                    <strong><code>{selectedInvoice.order_id}</code></strong>
                  </div>
                  <div>
                    <div style={{ color: dffColors.mutedText }}>Issued At (IST)</div>
                    <strong>{issuedIst} IST</strong>
                  </div>
                  <div>
                    <div style={{ color: dffColors.mutedText }}>GST Supply Type</div>
                    <strong>{isIntra ? "Intra-State (CGST + SGST)" : "Inter-State (IGST)"}</strong>
                  </div>
                </div>

                <div style={{ border: `1px solid ${dffColors.border}`, borderRadius: "8px", padding: "14px", backgroundColor: dffColors.ivory, fontSize: "0.875rem", marginBottom: "16px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                    <span>Taxable Value</span>
                    <strong>{formatPaiseToInr(snap.taxable_total_paise)}</strong>
                  </div>
                  {isIntra ? (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px", color: dffColors.mutedText }}>
                        <span>CGST</span>
                        <span>{formatPaiseToInr(cgstPaise)}</span>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: dffColors.mutedText }}>
                        <span>SGST</span>
                        <span>{formatPaiseToInr(sgstPaise)}</span>
                      </div>
                    </>
                  ) : (
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: dffColors.mutedText }}>
                      <span>IGST</span>
                      <span>{formatPaiseToInr(igstPaise)}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "8px", borderTop: `1px solid ${dffColors.border}`, fontWeight: 700, fontSize: "1rem", color: dffColors.brandNavy }}>
                    <span>Grand Total (Incl. GST)</span>
                    <span>{formatPaiseToInr(snap.grand_total_paise)}</span>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "0.75rem", color: dffColors.mutedText }}>
                    Immutable GST snapshot stored in DFFCommerce OS ledger.
                  </span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        minHeight: "38px",
                        padding: "0 14px",
                        borderRadius: "6px",
                        border: "none",
                        backgroundColor: dffColors.brandNavy,
                        color: dffColors.white,
                        fontWeight: 600,
                        fontSize: "0.8125rem",
                        cursor: "pointer",
                      }}
                    >
                      <Printer size={14} /> Print / Save PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(null)}
                      style={{
                        minHeight: "38px",
                        padding: "0 14px",
                        borderRadius: "6px",
                        border: `1px solid ${dffColors.border}`,
                        backgroundColor: dffColors.white,
                        fontWeight: 600,
                        fontSize: "0.8125rem",
                        cursor: "pointer",
                      }}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </main>
    </StorefrontShell>
  );
}
