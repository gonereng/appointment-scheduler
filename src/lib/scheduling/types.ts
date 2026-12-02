/**
 * Pure domain types for the scheduling engine.
 *
 * Conventions:
 * - Instants are UTC ISO strings or epoch milliseconds. Never local strings.
 * - Wall-clock values (availability rules, recurring series) are expressed in
 *   the business's IANA timezone as "minutes since local midnight".
 * - Local calendar dates are "YYYY-MM-DD" strings in the business timezone.
 */

/** 1 = Monday ... 7 = Sunday (ISO weekday, matches Luxon). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** A recurring weekly working window for one staff member. */
export interface AvailabilityRule {
  weekday: Weekday;
  /** Minutes since local midnight, inclusive. */
  startMin: number;
  /** Minutes since local midnight, exclusive. Must be > startMin. */
  endMin: number;
}

/**
 * A one-off override for a specific local date.
 * - `closed: true` removes all availability for that date.
 * - Otherwise `windows` REPLACES the weekly rules for that date.
 */
export interface AvailabilityException {
  date: string; // YYYY-MM-DD, business timezone
  closed?: boolean;
  windows?: Array<{ startMin: number; endMin: number }>;
}

/** Half-open interval [startMs, endMs) in epoch milliseconds (UTC). */
export interface Interval {
  startMs: number;
  endMs: number;
}

export interface ServiceTiming {
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
}

export interface SlotQuery {
  timezone: string;
  /** First local date to search, inclusive (YYYY-MM-DD). */
  fromDate: string;
  /** Last local date to search, inclusive (YYYY-MM-DD). */
  toDate: string;
  service: ServiceTiming;
  rules: AvailabilityRule[];
  exceptions?: AvailabilityException[];
  /**
   * Time the staff member is unavailable: existing bookings (already
   * including their own buffers), Google Calendar busy blocks, active holds.
   */
  busy: Interval[];
  /** "Now" in epoch ms. Injected for testability. */
  nowMs: number;
  /** Earliest bookable time = now + minNoticeMin. */
  minNoticeMin?: number;
  /** Latest bookable start = now + maxAdvanceDays. */
  maxAdvanceDays?: number;
  /** Spacing between candidate start times. Defaults to 15. */
  stepMin?: number;
}

export interface Slot {
  /** Appointment start (customer-facing), UTC ISO. */
  start: string;
  /** Appointment end, UTC ISO. */
  end: string;
  /** Interval that must be free, including buffers. Used for locking. */
  blocked: Interval;
}
