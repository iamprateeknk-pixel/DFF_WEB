/**
 * Customer Trust & Low-Friction Checkout Helpers (Storefront)
 * - Deterministic Indian 6-digit PIN -> City / State autofill (editable by shopper)
 * - Free-shipping threshold progress bar calculation (integer paise)
 */

export const FREE_SHIPPING_THRESHOLD_PAISE = 149900; // ₹1,499

export interface FreeShippingProgress {
  thresholdPaise: number;
  remainingPaise: number;
  percent: number;
  unlocked: boolean;
}

export function computeFreeShippingProgress(
  subtotalPaise: number,
  thresholdPaise: number = FREE_SHIPPING_THRESHOLD_PAISE,
): FreeShippingProgress {
  const safeSubtotal = Math.max(0, Math.round(subtotalPaise));
  const remainingPaise = Math.max(0, thresholdPaise - safeSubtotal);
  const percent =
    thresholdPaise > 0 ? Math.min(100, Math.round((safeSubtotal / thresholdPaise) * 100)) : 100;
  return {
    thresholdPaise,
    remainingPaise,
    percent,
    unlocked: remainingPaise === 0,
  };
}

export interface PinLocationHint {
  city: string;
  state: string;
}

const EXACT_PIN_MAP: Record<string, PinLocationHint> = {
  "302001": { city: "Jaipur", state: "Rajasthan" },
  "302002": { city: "Jaipur", state: "Rajasthan" },
  "302015": { city: "Jaipur", state: "Rajasthan" },
  "302017": { city: "Jaipur", state: "Rajasthan" },
  "302018": { city: "Jaipur", state: "Rajasthan" },
  "302020": { city: "Jaipur", state: "Rajasthan" },
  "302021": { city: "Jaipur", state: "Rajasthan" },
  "342001": { city: "Jodhpur", state: "Rajasthan" },
  "342003": { city: "Jodhpur", state: "Rajasthan" },
  "313001": { city: "Udaipur", state: "Rajasthan" },
  "324001": { city: "Kota", state: "Rajasthan" },
  "305001": { city: "Ajmer", state: "Rajasthan" },
  "110001": { city: "New Delhi", state: "Delhi" },
  "122001": { city: "Gurugram", state: "Haryana" },
  "201301": { city: "Noida", state: "Uttar Pradesh" },
  "400001": { city: "Mumbai", state: "Maharashtra" },
  "411001": { city: "Pune", state: "Maharashtra" },
  "560001": { city: "Bengaluru", state: "Karnataka" },
  "500001": { city: "Hyderabad", state: "Telangana" },
  "600001": { city: "Chennai", state: "Tamil Nadu" },
  "700001": { city: "Kolkata", state: "West Bengal" },
  "380001": { city: "Ahmedabad", state: "Gujarat" },
  "452001": { city: "Indore", state: "Madhya Pradesh" },
  "160001": { city: "Chandigarh", state: "Chandigarh" },
};

const PIN_PREFIX_2_MAP: Record<string, PinLocationHint> = {
  "11": { city: "New Delhi", state: "Delhi" },
  "12": { city: "Gurugram", state: "Haryana" },
  "13": { city: "Ambala", state: "Haryana" },
  "14": { city: "Ludhiana", state: "Punjab" },
  "16": { city: "Chandigarh", state: "Chandigarh" },
  "20": { city: "Noida", state: "Uttar Pradesh" },
  "22": { city: "Lucknow", state: "Uttar Pradesh" },
  "30": { city: "Jaipur", state: "Rajasthan" },
  "31": { city: "Udaipur", state: "Rajasthan" },
  "32": { city: "Kota", state: "Rajasthan" },
  "33": { city: "Bikaner", state: "Rajasthan" },
  "34": { city: "Jodhpur", state: "Rajasthan" },
  "38": { city: "Ahmedabad", state: "Gujarat" },
  "39": { city: "Surat", state: "Gujarat" },
  "40": { city: "Mumbai", state: "Maharashtra" },
  "41": { city: "Pune", state: "Maharashtra" },
  "45": { city: "Indore", state: "Madhya Pradesh" },
  "46": { city: "Bhopal", state: "Madhya Pradesh" },
  "50": { city: "Hyderabad", state: "Telangana" },
  "56": { city: "Bengaluru", state: "Karnataka" },
  "60": { city: "Chennai", state: "Tamil Nadu" },
  "70": { city: "Kolkata", state: "West Bengal" },
};

/**
 * Looks up City & State for a valid 6-digit Indian PIN code.
 * Returns null for invalid or unmapped PINs so shoppers can still type freely.
 */
export function lookupIndianPinLocation(pinCode: string): PinLocationHint | null {
  const clean = pinCode.trim();
  if (!/^[1-9]\d{5}$/.test(clean)) return null;
  if (EXACT_PIN_MAP[clean]) return EXACT_PIN_MAP[clean]!;
  const prefix2 = clean.slice(0, 2);
  return PIN_PREFIX_2_MAP[prefix2] ?? null;
}

export interface PackValueCandidate {
  id: string;
  pricePaise: number;
  netWeightG: number;
  availableQty: number;
}

/**
 * Identifies the in-stock variant with the lowest per-100g price when a product
 * has 2+ in-stock pack sizes (Farmley / Annvanta honest unit-price comparison).
 */
export function findBestValueVariantId(
  variants: ReadonlyArray<PackValueCandidate>,
): string | null {
  const available = variants.filter((v) => v.availableQty > 0 && v.netWeightG > 0);
  if (available.length < 2) return null;
  let best = available[0]!;
  let bestPer100g = (best.pricePaise * 100) / best.netWeightG;
  for (let i = 1; i < available.length; i++) {
    const candidate = available[i]!;
    const per100g = (candidate.pricePaise * 100) / candidate.netWeightG;
    if (per100g < bestPer100g) {
      best = candidate;
      bestPer100g = per100g;
    }
  }
  return best.id;
}
