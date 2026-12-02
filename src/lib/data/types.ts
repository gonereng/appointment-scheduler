/**
 * Persisted entities. Mirrors the Appwrite tables in scripts/setup-appwrite.mjs.
 * Datetimes are UTC ISO strings; local dates are YYYY-MM-DD in business tz.
 */
import type { Weekday } from "@/lib/scheduling/types";

export type Plan = "free" | "solo" | "team";
export type DepositType = "none" | "fixed" | "percent";

export interface Business {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  timezone: string;
  currency: string; // ISO 4217, lowercase for Stripe ("usd")
  description?: string;
  stripeAccountId?: string;
  stripeChargesEnabled: boolean;
  cancelPolicyHours: number;
  minNoticeMin: number;
  maxAdvanceDays: number;
  plan: Plan;
}

export interface Service {
  id: string;
  businessId: string;
  name: string;
  description?: string;
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  priceCents: number;
  depositType: DepositType;
  depositValue: number;
  allowRecurring: boolean;
  active: boolean;
  sortOrder: number;
}

export interface Staff {
  id: string;
  businessId: string;
  userId?: string;
  name: string;
  email?: string;
  serviceIds: string[];
  active: boolean;
}

export interface AvailabilityRuleRow {
  id: string;
  staffId: string;
  weekday: Weekday;
  startMin: number;
  endMin: number;
}

export interface AvailabilityExceptionRow {
  id: string;
  staffId: string;
  date: string;
  closed: boolean;
  windows?: Array<{ startMin: number; endMin: number }>;
}

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "cancelled"
  | "expired"
  | "completed"
  | "no_show";

export type DepositStatus = "none" | "pending" | "paid" | "refunded" | "forfeited";

export interface Customer {
  name: string;
  email: string;
  phone?: string;
  notes?: string;
}

export interface BookingSeries {
  id: string;
  businessId: string;
  staffId: string;
  serviceId: string;
  intervalWeeks: 1 | 2 | 3 | 4;
  startDate: string;
  startMin: number;
  untilDate?: string;
  count?: number;
  materializedThrough: string;
  status: "active" | "cancelled";
  customer: Customer;
  /** Shared by all bookings in a series. Manage token = HMAC(secret, manageKey). */
  manageKey: string;
}

export interface Booking {
  id: string;
  businessId: string;
  staffId: string;
  serviceId: string;
  seriesId?: string;
  seriesIndex?: number;
  startUtc: string;
  endUtc: string;
  blockedStartUtc: string;
  blockedEndUtc: string;
  status: BookingStatus;
  holdExpiresAt?: string;
  customer: Customer;
  priceCents: number;
  depositCents: number;
  depositStatus: DepositStatus;
  checkoutSessionId?: string;
  paymentIntentId?: string;
  gcalEventId?: string;
  /** Shared by all bookings in a series. Manage token = HMAC(secret, manageKey). */
  manageKey: string;
  createdAt: string;
}

/** Statuses that occupy time on the calendar. */
export const ACTIVE_STATUSES: BookingStatus[] = ["pending", "confirmed"];
