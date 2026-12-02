import { DateTime } from "luxon";
import { randomUUID } from "node:crypto";
import { SlotTakenError, type Repo } from "@/lib/data/repo";
import {
  ACTIVE_STATUSES,
  type Booking,
  type BookingSeries,
  type Business,
  type Service,
  type Staff,
} from "@/lib/data/types";
import { lockIdsFor } from "@/lib/scheduling/locks";
import { checkSeriesConflicts, expandSeries, type Occurrence } from "@/lib/scheduling/recurrence";
import { generateSlots } from "@/lib/scheduling/slots";
import type { Interval, Slot } from "@/lib/scheduling/types";
import { depositCents, type BookingRequest } from "@/lib/validation";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { CalendarProvider, Notifier, PaymentProvider } from "./providers";
import { managePath } from "./tokens";

export interface Deps {
  repo: Repo;
  payments: PaymentProvider;
  calendar: CalendarProvider;
  notifier: Notifier;
  now: () => number;
  /** Absolute base URL for links in emails / Stripe redirects. */
  appUrl: string;
}

export class BookingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BookingError";
  }
}

export const HOLD_MINUTES = 15;
export const SERIES_HORIZON_WEEKS = 12;
export const SLOT_STEP_MIN = 30;

const iso = (ms: number) => new Date(ms).toISOString();
const DAY_MS = 24 * 60 * 60_000;

// ---------------------------------------------------------------------------
// Loading & availability
// ---------------------------------------------------------------------------

/** Deposits are only collected once the business can accept payments. */
export function effectiveDeposit(business: Business, service: Service): number {
  return business.stripeChargesEnabled ? depositCents(service) : 0;
}

export interface BookingContext {
  business: Business;
  service: Service;
  staff: Staff;
}

export async function loadContext(
  deps: Deps,
  slug: string,
  serviceId: string,
  staffId: string,
): Promise<BookingContext> {
  const business = await deps.repo.getBusinessBySlug(slug);
  if (!business) throw new BookingError("Business not found");
  const [service, staff] = await Promise.all([
    deps.repo.getService(serviceId),
    deps.repo.getStaff(staffId),
  ]);
  if (!service || service.businessId !== business.id || !service.active) {
    throw new BookingError("Service not available");
  }
  if (!staff || staff.businessId !== business.id || !staff.active) {
    throw new BookingError("Staff member not available");
  }
  if (!staff.serviceIds.includes(service.id)) {
    throw new BookingError(`${staff.name} does not offer ${service.name}`);
  }
  return { business, service, staff };
}

/** Busy time for a staff member: active bookings (with buffers) + calendar. */
export async function busyFor(
  deps: Deps,
  staffId: string,
  fromMs: number,
  toMs: number,
): Promise<Interval[]> {
  const now = deps.now();
  const [bookings, calendarBusy] = await Promise.all([
    deps.repo.listBookings({
      staffId,
      fromUtc: iso(fromMs),
      toUtc: iso(toMs),
      statuses: ACTIVE_STATUSES,
    }),
    deps.calendar.getBusy(staffId, new Date(fromMs), new Date(toMs)),
  ]);
  const fromBookings = bookings
    .filter((b) => !(b.status === "pending" && b.holdExpiresAt && Date.parse(b.holdExpiresAt) < now))
    .map((b) => ({ startMs: Date.parse(b.blockedStartUtc), endMs: Date.parse(b.blockedEndUtc) }));
  return [...fromBookings, ...calendarBusy];
}

export async function getAvailability(
  deps: Deps,
  ctx: BookingContext,
  fromDate: string,
  toDate: string,
  opts: { ignoreMaxAdvance?: boolean } = {},
): Promise<Slot[]> {
  const { business, service, staff } = ctx;
  const tz = business.timezone;
  const fromMs = DateTime.fromISO(fromDate, { zone: tz }).toMillis() - DAY_MS;
  const toMs = DateTime.fromISO(toDate, { zone: tz }).toMillis() + 2 * DAY_MS;
  const [rules, exceptions, busy] = await Promise.all([
    deps.repo.listRules(staff.id),
    deps.repo.listExceptions(staff.id),
    busyFor(deps, staff.id, fromMs, toMs),
  ]);
  return generateSlots({
    timezone: tz,
    fromDate,
    toDate,
    service,
    rules,
    exceptions,
    busy,
    nowMs: deps.now(),
    minNoticeMin: business.minNoticeMin,
    maxAdvanceDays: opts.ignoreMaxAdvance ? undefined : business.maxAdvanceDays,
    stepMin: SLOT_STEP_MIN,
  });
}

function localParts(ms: number, tz: string) {
  const dt = DateTime.fromMillis(ms, { zone: tz });
  return { date: dt.toISODate()!, minutes: dt.hour * 60 + dt.minute };
}

// ---------------------------------------------------------------------------
// Recurring preview
// ---------------------------------------------------------------------------

export interface SeriesPreview {
  occurrences: Array<{ start: string; localDate: string; available: boolean }>;
}

async function planSeries(
  deps: Deps,
  ctx: BookingContext,
  startMs: number,
  intervalWeeks: 1 | 2 | 3 | 4,
  count?: number,
) {
  const tz = ctx.business.timezone;
  const { date, minutes } = localParts(startMs, tz);
  const toDate = DateTime.fromISO(date, { zone: tz })
    .plus({ weeks: SERIES_HORIZON_WEEKS })
    .toISODate()!;
  const rule = { intervalWeeks, startDate: date, startMin: minutes, count };
  const occurrences = expandSeries(rule, ctx.service, tz, date, toDate);
  const slots = await getAvailability(deps, ctx, date, toDate, { ignoreMaxAdvance: true });
  const free = new Set(slots.map((s) => s.start));
  const report = checkSeriesConflicts(occurrences, [], (o) => free.has(o.start));
  return { rule, toDate, occurrences, report };
}

export async function previewSeries(
  deps: Deps,
  ctx: BookingContext,
  start: string,
  intervalWeeks: 1 | 2 | 3 | 4,
  count?: number,
): Promise<SeriesPreview> {
  if (!ctx.service.allowRecurring) throw new BookingError("This service can't be booked as recurring");
  const { occurrences, report } = await planSeries(deps, ctx, Date.parse(start), intervalWeeks, count);
  const conflicts = new Set(report.conflicts.map((o) => o.index));
  return {
    occurrences: occurrences.map((o) => ({
      start: o.start,
      localDate: o.localDate,
      available: !conflicts.has(o.index),
    })),
  };
}

// ---------------------------------------------------------------------------
// Creating bookings
// ---------------------------------------------------------------------------

export interface BookingResult {
  bookingId: string;
  /** Where to send the customer next (checkout or manage page). */
  redirectTo: string;
  skippedDates: string[];
}

function newManageKey() {
  return randomUUID().replace(/-/g, "").slice(0, 32);
}

/** Lazily expire stale holds for one staff member so their locks free up. */
async function expireStaleHolds(deps: Deps, staffId: string) {
  const now = deps.now();
  const pending = await deps.repo.listBookings({ staffId, statuses: ["pending"] });
  for (const b of pending) {
    if (b.holdExpiresAt && Date.parse(b.holdExpiresAt) < now) {
      await deps.repo.updateBooking(b.id, { status: "expired" });
      await deps.repo.releaseLocks(b.id);
    }
  }
}

function bookingFromSlot(
  ctx: BookingContext,
  slot: { start: string; end: string; blocked: Interval },
  extra: Partial<Booking> & Pick<Booking, "customer" | "manageKey" | "status" | "depositCents" | "depositStatus">,
  nowMs: number,
): Omit<Booking, "id"> {
  return {
    businessId: ctx.business.id,
    staffId: ctx.staff.id,
    serviceId: ctx.service.id,
    startUtc: slot.start,
    endUtc: slot.end,
    blockedStartUtc: iso(slot.blocked.startMs),
    blockedEndUtc: iso(slot.blocked.endMs),
    priceCents: ctx.service.priceCents,
    createdAt: iso(nowMs),
    ...extra,
  };
}

export async function requestBooking(deps: Deps, input: BookingRequest): Promise<BookingResult> {
  const ctx = await loadContext(deps, input.businessSlug, input.serviceId, input.staffId);
  const { business, service, staff } = ctx;
  const now = deps.now();
  const startMs = Date.parse(input.start);
  const tz = business.timezone;

  await expireStaleHolds(deps, staff.id);

  const { date } = localParts(startMs, tz);
  const daySlots = await getAvailability(deps, ctx, date, date);
  const slot = daySlots.find((s) => Date.parse(s.start) === startMs);
  if (!slot) throw new BookingError("That time is no longer available. Please pick another.");

  const deposit = effectiveDeposit(business, service);
  const needsPayment = deposit > 0;
  const manageKey = newManageKey();
  const holdExpiresAt = needsPayment ? iso(now + HOLD_MINUTES * 60_000) : undefined;
  const status = needsPayment ? "pending" : "confirmed";

  // --- One-off -------------------------------------------------------------
  if (!input.recurrence) {
    const booking = await deps.repo.createBookingWithLocks(
      bookingFromSlot(ctx, slot, {
        customer: input.customer,
        manageKey,
        status,
        holdExpiresAt,
        depositCents: deposit,
        depositStatus: needsPayment ? "pending" : "none",
      }, now),
      lockIdsFor(staff.id, slot.blocked),
    );
    return finishCreate(deps, ctx, [booking], [], needsPayment);
  }

  // --- Recurring -----------------------------------------------------------
  if (!service.allowRecurring) throw new BookingError("This service can't be booked as recurring");
  const { rule, toDate, report } = await planSeries(
    deps, ctx, startMs, input.recurrence.intervalWeeks, input.recurrence.count,
  );
  const first = report.available.find((o) => o.index === 0);
  if (!first) throw new BookingError("The first appointment in this series is not available.");

  const series = await deps.repo.createSeries({
    businessId: business.id,
    staffId: staff.id,
    serviceId: service.id,
    intervalWeeks: rule.intervalWeeks,
    startDate: rule.startDate,
    startMin: rule.startMin,
    count: rule.count,
    materializedThrough: toDate,
    status: "active",
    customer: input.customer,
    manageKey,
  });

  const created: Booking[] = [];
  const skipped: Occurrence[] = [...report.conflicts];
  for (const occ of report.available) {
    const isFirst = occ.index === 0;
    try {
      const b = await deps.repo.createBookingWithLocks(
        bookingFromSlot(ctx, occ, {
          customer: input.customer,
          manageKey,
          status,
          holdExpiresAt,
          seriesId: series.id,
          seriesIndex: occ.index,
          depositCents: isFirst ? deposit : 0,
          depositStatus: isFirst && needsPayment ? "pending" : "none",
        }, now),
        lockIdsFor(staff.id, occ.blocked),
      );
      created.push(b);
    } catch (e) {
      if (!(e instanceof SlotTakenError)) throw e;
      if (isFirst) {
        await deps.repo.updateSeries(series.id, { status: "cancelled" });
        throw new BookingError("That time was just booked by someone else. Please pick another.");
      }
      skipped.push(occ);
    }
  }
  return finishCreate(deps, ctx, created, skipped, needsPayment);
}

async function finishCreate(
  deps: Deps,
  ctx: BookingContext,
  bookings: Booking[],
  skipped: Occurrence[],
  needsPayment: boolean,
): Promise<BookingResult> {
  const first = bookings[0];
  const manage = managePath(first.id, first.manageKey);
  const skippedDates = skipped.map((o) => o.localDate).sort();

  if (needsPayment) {
    const { sessionId, url } = await deps.payments.createDepositCheckout({
      booking: first,
      business: ctx.business,
      service: ctx.service,
      successUrl: `${deps.appUrl}${manage}&paid=1`,
      cancelUrl: `${deps.appUrl}/${ctx.business.slug}?cancelled=1`,
    });
    await deps.repo.updateBooking(first.id, { checkoutSessionId: sessionId });
    return { bookingId: first.id, redirectTo: url, skippedDates };
  }

  await onConfirmed(deps, ctx, bookings, skippedDates);
  return { bookingId: first.id, redirectTo: manage, skippedDates };
}

// ---------------------------------------------------------------------------
// Payment confirmation (Stripe webhook / mock checkout)
// ---------------------------------------------------------------------------

async function contextFor(deps: Deps, b: Booking): Promise<BookingContext> {
  const [business, service, staff] = await Promise.all([
    deps.repo.getBusiness(b.businessId),
    deps.repo.getService(b.serviceId),
    deps.repo.getStaff(b.staffId),
  ]);
  if (!business || !service || !staff) throw new BookingError("Booking data is incomplete");
  return { business, service, staff };
}

/** Bookings created together with `b` (the whole series, or just `b`). */
async function groupOf(deps: Deps, b: Booking): Promise<Booking[]> {
  if (!b.seriesId) return [b];
  return deps.repo.listBookings({ seriesId: b.seriesId });
}

/** Idempotent: safe to call multiple times for the same booking. */
export async function confirmDeposit(
  deps: Deps,
  bookingId: string,
  payment: { paymentIntentId?: string } = {},
): Promise<Booking> {
  const booking = await deps.repo.getBooking(bookingId);
  if (!booking) throw new BookingError("Booking not found");
  if (booking.depositStatus === "paid" || booking.status === "confirmed") return booking;
  const ctx = await contextFor(deps, booking);

  // Paid after the hold expired: try to re-acquire the time; refund if lost.
  if (booking.status === "expired") {
    try {
      await deps.repo.acquireLocks(booking.id, booking.staffId, lockIdsFor(booking.staffId, {
        startMs: Date.parse(booking.blockedStartUtc),
        endMs: Date.parse(booking.blockedEndUtc),
      }));
    } catch (e) {
      if (!(e instanceof SlotTakenError)) throw e;
      await deps.payments.refundDeposit({ booking, business: ctx.business });
      const cancelled = await deps.repo.updateBooking(booking.id, {
        status: "cancelled",
        depositStatus: "refunded",
        paymentIntentId: payment.paymentIntentId,
      });
      await deps.notifier.send({
        to: booking.customer.email,
        subject: `Your booking with ${ctx.business.name} could not be completed`,
        text: `Your payment arrived after the time was taken by someone else. Your deposit has been refunded in full.`,
      });
      return cancelled;
    }
  }

  const group = (await groupOf(deps, booking)).filter(
    (b) => b.id === booking.id || b.status === "pending",
  );
  const confirmed: Booking[] = [];
  for (const b of group) {
    confirmed.push(
      await deps.repo.updateBooking(b.id, {
        status: "confirmed",
        holdExpiresAt: undefined,
        ...(b.id === booking.id
          ? { depositStatus: "paid" as const, paymentIntentId: payment.paymentIntentId }
          : {}),
      }),
    );
  }
  await onConfirmed(deps, ctx, confirmed, []);
  return (await deps.repo.getBooking(booking.id))!;
}

async function onConfirmed(
  deps: Deps,
  ctx: BookingContext,
  bookings: Booking[],
  skippedDates: string[],
) {
  const { business, service, staff } = ctx;
  for (const b of bookings) {
    const eventId = await deps.calendar.upsertEvent({ booking: b, business, service, staff });
    if (eventId) await deps.repo.updateBooking(b.id, { gcalEventId: eventId });
  }
  const first = bookings[0];
  const series = first.seriesId ? await deps.repo.getSeries(first.seriesId) : null;
  const repeat = series
    ? `Repeats every ${series.intervalWeeks === 1 ? "week" : `${series.intervalWeeks} weeks`}.`
    : "";
  const tz = business.timezone;
  const when = formatDateTime(first.startUtc, tz);
  const link = `${deps.appUrl}${managePath(first.id, first.manageKey)}`;
  const balance = first.priceCents - first.depositCents;
  const lines = [
    `Hi ${first.customer.name},`,
    ``,
    `You're booked: ${service.name} with ${staff.name} on ${when}.`,
    series ? `${repeat} The next ${bookings.length} appointments are scheduled.` : ``,
    skippedDates.length
      ? `These dates were not available and were skipped: ${skippedDates.join(", ")}. ${business.name} will be in touch.`
      : ``,
    first.depositCents
      ? `Deposit paid: ${formatMoney(first.depositCents, business.currency)}. Balance due in person: ${formatMoney(balance, business.currency)}.`
      : `Price: ${formatMoney(first.priceCents, business.currency)}, paid in person.`,
    ``,
    `Need to cancel or change? ${link}`,
    `Free cancellation up to ${business.cancelPolicyHours} hours before.`,
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
  await deps.notifier.send({
    to: first.customer.email,
    subject: `Confirmed: ${service.name} on ${when}`,
    text: lines.join("\n"),
  });
  await deps.notifier.send({
    to: `owner@${business.slug}`,
    subject: `New booking: ${first.customer.name}, ${service.name}`,
    text: `${first.customer.name} (${first.customer.email}) booked ${service.name} with ${staff.name} on ${when}.` +
      (series ? ` ${repeat} ${bookings.length} appointments scheduled.` : "") +
      (skippedDates.length ? ` Skipped (conflicts): ${skippedDates.join(", ")}.` : ""),
  });
}

// ---------------------------------------------------------------------------
// Cancellation & outcomes
// ---------------------------------------------------------------------------

export type CancelScope = "one" | "following";

export function isRefundable(b: Booking, business: Business, nowMs: number): boolean {
  return Date.parse(b.startUtc) - nowMs >= business.cancelPolicyHours * 60 * 60_000;
}

export async function cancelBooking(
  deps: Deps,
  bookingId: string,
  opts: { actor: "customer" | "owner"; scope?: CancelScope },
): Promise<Booking[]> {
  const booking = await deps.repo.getBooking(bookingId);
  if (!booking) throw new BookingError("Booking not found");
  if (!ACTIVE_STATUSES.includes(booking.status)) throw new BookingError("This booking is already closed");
  const ctx = await contextFor(deps, booking);
  const now = deps.now();
  if (opts.actor === "customer" && Date.parse(booking.startUtc) < now) {
    throw new BookingError("This appointment has already started");
  }

  let targets = [booking];
  if (opts.scope === "following" && booking.seriesId) {
    targets = (await deps.repo.listBookings({ seriesId: booking.seriesId, statuses: ACTIVE_STATUSES }))
      .filter((b) => b.startUtc >= booking.startUtc);
    const series = await deps.repo.getSeries(booking.seriesId);
    if (series) {
      const until = DateTime.fromISO(booking.startUtc, { zone: ctx.business.timezone })
        .minus({ days: 1 })
        .toISODate()!;
      await deps.repo.updateSeries(series.id, booking.seriesIndex === 0
        ? { status: "cancelled" }
        : { untilDate: until });
    }
  }

  const result: Booking[] = [];
  for (const b of targets) {
    let depositStatus = b.depositStatus;
    if (b.depositStatus === "paid") {
      const refund = opts.actor === "owner" || isRefundable(b, ctx.business, now);
      if (refund) await deps.payments.refundDeposit({ booking: b, business: ctx.business });
      depositStatus = refund ? "refunded" : "forfeited";
    } else if (b.depositStatus === "pending") {
      depositStatus = "none";
    }
    await deps.repo.releaseLocks(b.id);
    if (b.gcalEventId) await deps.calendar.deleteEvent({ booking: b });
    result.push(await deps.repo.updateBooking(b.id, { status: "cancelled", depositStatus, holdExpiresAt: undefined }));
  }

  const tz = ctx.business.timezone;
  const first = result[0];
  const depositNote =
    first.depositStatus === "refunded" ? " Your deposit will be refunded."
    : first.depositStatus === "forfeited" ? ` The deposit is non-refundable within ${ctx.business.cancelPolicyHours} hours of the appointment.`
    : "";
  await deps.notifier.send({
    to: booking.customer.email,
    subject: `Cancelled: ${ctx.service.name} on ${formatDateTime(booking.startUtc, tz)}`,
    text: `Your ${result.length > 1 ? `${result.length} appointments starting ` : "appointment "}on ${formatDateTime(booking.startUtc, tz)} ${result.length > 1 ? "have" : "has"} been cancelled.${depositNote}`,
  });
  return result;
}

export async function setOutcome(
  deps: Deps,
  bookingId: string,
  outcome: "completed" | "no_show",
): Promise<Booking> {
  const b = await deps.repo.getBooking(bookingId);
  if (!b) throw new BookingError("Booking not found");
  if (b.status !== "confirmed" && b.status !== "completed" && b.status !== "no_show") {
    throw new BookingError("Only confirmed bookings can be marked");
  }
  const depositStatus =
    outcome === "no_show" && b.depositStatus === "paid" ? "forfeited"
    : outcome === "completed" && b.depositStatus === "forfeited" ? "paid"
    : b.depositStatus;
  return deps.repo.updateBooking(bookingId, { status: outcome, depositStatus });
}

// ---------------------------------------------------------------------------
// Cron jobs
// ---------------------------------------------------------------------------

/** Expire unpaid holds and free their time. */
export async function expireHolds(deps: Deps): Promise<number> {
  const now = deps.now();
  const pending = await deps.repo.listBookings({ statuses: ["pending"] });
  let n = 0;
  for (const b of pending) {
    if (b.holdExpiresAt && Date.parse(b.holdExpiresAt) < now) {
      await deps.repo.updateBooking(b.id, { status: "expired" });
      await deps.repo.releaseLocks(b.id);
      n++;
    }
  }
  return n;
}

/** Extend active series to the rolling horizon. Conflicting dates are skipped. */
export async function materializeSeries(deps: Deps): Promise<number> {
  let created = 0;
  for (const series of await deps.repo.listActiveSeries()) {
    const business = await deps.repo.getBusiness(series.businessId);
    if (!business) continue;
    const ctx = await contextFor(deps, {
      businessId: series.businessId,
      serviceId: series.serviceId,
      staffId: series.staffId,
    } as Booking).catch(() => null);
    if (!ctx) continue;
    const tz = business.timezone;
    const horizon = DateTime.fromMillis(deps.now(), { zone: tz })
      .plus({ weeks: SERIES_HORIZON_WEEKS })
      .toISODate()!;
    if (horizon <= series.materializedThrough) continue;
    const from = DateTime.fromISO(series.materializedThrough, { zone: tz }).plus({ days: 1 }).toISODate()!;
    created += await materializeRange(deps, ctx, series, from, horizon);
    await deps.repo.updateSeries(series.id, { materializedThrough: horizon });
  }
  return created;
}

async function materializeRange(
  deps: Deps,
  ctx: BookingContext,
  series: BookingSeries,
  fromDate: string,
  toDate: string,
): Promise<number> {
  const occurrences = expandSeries(series, ctx.service, ctx.business.timezone, fromDate, toDate);
  if (!occurrences.length) return 0;
  const slots = await getAvailability(deps, ctx, fromDate, toDate, { ignoreMaxAdvance: true });
  const free = new Set(slots.map((s) => s.start));
  let n = 0;
  for (const occ of occurrences) {
    if (!free.has(occ.start)) continue;
    try {
      await deps.repo.createBookingWithLocks(
        bookingFromSlot(ctx, occ, {
          customer: series.customer,
          manageKey: series.manageKey,
          status: "confirmed",
          seriesId: series.id,
          seriesIndex: occ.index,
          depositCents: 0,
          depositStatus: "none",
        }, deps.now()),
        lockIdsFor(ctx.staff.id, occ.blocked),
      );
      n++;
    } catch (e) {
      if (!(e instanceof SlotTakenError)) throw e;
    }
  }
  return n;
}
