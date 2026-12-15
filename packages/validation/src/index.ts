import { z } from "zod";

/** Indian 6-digit postal PIN code (cannot start with 0). */
export const IndianPinSchema = z
  .string()
  .trim()
  .regex(/^[1-9][0-9]{5}$/, "Enter a valid 6-digit Indian PIN code");

/** Indian 10-digit mobile number (starts with 6-9). */
export const IndianPhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9][0-9]{9}$/, "Enter a valid 10-digit Indian mobile number");

/** Non-negative integer paise (100 paise = ₹1.00). */
export const PaiseSchema = z
  .number()
  .int("Amount must be integer paise")
  .nonnegative("Amount cannot be negative")
  .safe();

export const CheckoutAddressSchema = z.object({
  recipient_name: z.string().trim().min(2).max(120),
  phone: IndianPhoneSchema,
  pin_code: IndianPinSchema,
  city: z.string().trim().min(2).max(80),
  state: z.string().trim().min(2).max(80),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
});

export const PaymentPreferenceSchema = z.enum(["prepaid", "cod"]);

export const CheckoutQuoteRequestSchema = z.object({
  cart_id: z.string().min(1),
  cart_version: z.number().int().positive(),
  address: CheckoutAddressSchema,
  payment_preference: PaymentPreferenceSchema,
});

export const CourierPolicyPatchSchema = z.object({
  expected_version: z.number().int().positive(),
  enabled: z.boolean(),
  priority: z.number().int().min(1).max(1000),
  cod_allowed: z.boolean().default(true),
  max_weight_g: z.number().int().positive().nullable().optional(),
  max_freight_paise: PaiseSchema.nullable().optional(),
  excluded_states: z.array(z.string().trim().min(2)).default([]),
  excluded_pins: z.array(IndianPinSchema).default([]),
  reason: z.string().trim().min(3).max(500).optional(),
});

/** Format integer paise as Indian Rupees (e.g. 49900 -> "₹499.00"). */
export function formatPaiseToInr(paise: number): string {
  const validated = PaiseSchema.parse(paise);
  const rupees = (validated / 100).toFixed(2);
  return `₹${rupees}`;
}

export type CheckoutAddressInput = z.infer<typeof CheckoutAddressSchema>;
export type CheckoutQuoteRequestInput = z.infer<typeof CheckoutQuoteRequestSchema>;
export type CourierPolicyPatchInput = z.infer<typeof CourierPolicyPatchSchema>;
