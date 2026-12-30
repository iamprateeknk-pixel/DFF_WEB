/** Uniform REST error envelope (V1.3 Section 17 & Annex 04). */
export interface FieldError {
  field: string;
  message: string;
}

export interface ApiErrorEnvelope {
  code: string;
  message: string;
  request_id: string;
  retryable: boolean;
  field_errors?: FieldError[];
}

/** Independent commerce state machines (V1.3 Section 09). */
export type OrderStatus =
  | "draft"
  | "pending_payment"
  | "pending_cod_review"
  | "confirmed"
  | "completed"
  | "cancelled";

export type PaymentStatus =
  | "pending"
  | "authorized"
  | "captured"
  | "failed"
  | "expired"
  | "partially_refunded"
  | "refunded"
  | "cod_due"
  | "cod_collected"
  | "cod_remitted";

export type FulfillmentStatus =
  | "unallocated"
  | "reserved"
  | "picking"
  | "picked"
  | "packing"
  | "qc_passed"
  | "ready"
  | "handed_over";

export type ParcelStatus =
  | "awb_assigned"
  | "pickup_scheduled"
  | "picked_up"
  | "in_transit"
  | "out_for_delivery"
  | "delivered"
  | "exception"
  | "ndr"
  | "rto"
  | "lost"
  | "damaged";

export type ServiceabilityStatus = "serviceable" | "unserviceable" | "unknown";

export interface QuoteTotalsPaise {
  subtotal_paise: number;
  discount_paise: number;
  shipping_paise: number;
  cod_fee_paise: number;
  tax_paise: number;
  total_paise: number;
}

export interface CheckoutQuoteDto {
  quote_id: string;
  status: ServiceabilityStatus;
  policy_version: number;
  expires_at: string;
  eta_min_date: string | null;
  eta_max_date: string | null;
  allowed_payment_methods: Array<"prepaid" | "cod">;
  totals: QuoteTotalsPaise;
}

/** Supported courier/aggregator API providers (Blue Dart, Delhivery, Shiprocket, Shipmozo). */
export type CourierProvider = "shiprocket" | "shipmozo" | "delhivery" | "bluedart";

/** Local courier policy record used by checkout quotes and dispatch AWB assignment. */
export interface CourierPolicyRule {
  provider: CourierProvider;
  provider_service_id: string;
  service_name: string;
  enabled: boolean;
  priority: number;
  cod_allowed: boolean;
  max_weight_g: number | null;
  max_freight_paise: number | null;
  excluded_states: string[];
  excluded_pins: string[];
  version: number;
}

/** Provider webhook & domain event envelope (V1.3 Section 18). */
export interface DomainEventEnvelope<TPayload = unknown> {
  event_id: string;
  provider: string;
  type: string;
  provider_object_id: string;
  occurred_at: string;
  received_at: string;
  schema_version: number;
  correlation_id: string;
  payload: TPayload;
}
