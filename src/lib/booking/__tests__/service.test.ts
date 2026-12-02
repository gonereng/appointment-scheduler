import { beforeEach, describe, expect, it } from "vitest";
import { MockRepo } from "@/lib/data/mock-repo";
import { MockCalendar, MockNotifier, MockPayments } from "../providers";
import {
  BookingError,
  cancelBooking,
  confirmDeposit,
  expireHolds,
  getAvailability,
  materializeSeries,
  previewSeries,
  requestBooking,
  setOutcome,
  type Deps,
} from "../service";
import { verifyManageToken } from "../tokens";
import type { Business, Service, Staff } from "@/lib/data/types";

// Monday 2027-01-04 00:00 New York
let now = Date.parse("2027-01-04T05:00:00Z");
let deps: Deps & { repo: MockRepo; payments: MockPayments; notifier: MockNotifier; calendar: MockCalendar };
let business: Business;
let service: Service;
let staff: Staff;

const customer = { name: "Ann", email: "ann@example.com" };
const at = (local: string) => new Date(Date.parse(local)).toISOString(); // pass Z times

beforeEach(async () => {
  now = Date.parse("2027-01-04T05:00:00Z");
  const repo = new MockRepo();
  deps = {
    repo,
    payments: new MockPayments(),
    calendar: new MockCalendar(),
    notifier: new MockNotifier(),
    now: () => now,
    appUrl: "http://test",
  };
  business = await repo.createBusiness({
    ownerId: "o", slug: "acme", name: "Acme", timezone: "America/New_York", currency: "usd",
    stripeChargesEnabled: true, cancelPolicyHours: 24, minNoticeMin: 60, maxAdvanceDays: 60, plan: "free",
  });
  service = await repo.createService({
    businessId: business.id, name: "Clean", durationMin: 120, bufferBeforeMin: 0, bufferAfterMin: 30,
    priceCents: 10000, depositType: "percent", depositValue: 20, allowRecurring: true, active: true, sortOrder: 0,
  });
  staff = await repo.createStaff({ businessId: business.id, name: "Maria", serviceIds: [service.id], active: true });
  await repo.replaceRules(staff.id, [1, 2, 3, 4, 5].map((weekday) => ({ weekday: weekday as 1, startMin: 540, endMin: 1020 })));
});

const req = (start: string, extra = {}) => ({
  businessSlug: "acme", serviceId: service.id, staffId: staff.id, start, customer, ...extra,
});

describe("requestBooking (deposit)", () => {
  it("holds the slot, redirects to checkout, and confirms on payment", async () => {
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    expect(res.redirectTo).toMatch(/^\/checkout\/mock\//);
    let b = (await deps.repo.getBooking(res.bookingId))!;
    expect(b.status).toBe("pending");
    expect(b.depositCents).toBe(2000);
    expect(b.depositStatus).toBe("pending");

    // slot is gone for others (120 min + 30 buffer => 9:00-11:30 blocked)
    const ctx = { business, service, staff };
    const slots = await getAvailability(deps, ctx, "2027-01-05", "2027-01-05");
    expect(slots.map((s) => s.start)).not.toContain(at("2027-01-05T14:00:00Z"));
    expect(slots.map((s) => s.start)).not.toContain(at("2027-01-05T16:00:00Z")); // 11:00 overlaps buffer
    expect(slots[0].start).toBe(at("2027-01-05T16:30:00Z")); // 11:30

    b = await confirmDeposit(deps, res.bookingId, { paymentIntentId: "pi_1" });
    expect(b.status).toBe("confirmed");
    expect(b.depositStatus).toBe("paid");
    expect(b.gcalEventId).toBeTruthy();
    expect(deps.notifier.outbox.some((e) => e.to === customer.email && e.subject.startsWith("Confirmed"))).toBe(true);
    expect(verifyManageToken(b.manageKey, deps.notifier.outbox.find((e) => e.to === customer.email)!.text.match(/t=([\w-]+)/)![1])).toBe(true);
  });

  it("confirmDeposit is idempotent", async () => {
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    await confirmDeposit(deps, res.bookingId);
    await confirmDeposit(deps, res.bookingId);
    expect(deps.notifier.outbox.filter((e) => e.to === customer.email)).toHaveLength(1);
  });

  it("rejects a second booking for an overlapping time", async () => {
    await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    await expect(requestBooking(deps, req(at("2027-01-05T14:00:00Z")))).rejects.toBeInstanceOf(BookingError);
  });

  it("rejects times outside availability or within min notice", async () => {
    await expect(requestBooking(deps, req(at("2027-01-05T12:00:00Z")))).rejects.toThrow(/no longer available/);
    now = Date.parse("2027-01-05T13:30:00Z");
    await expect(requestBooking(deps, req(at("2027-01-05T14:00:00Z")))).rejects.toThrow(/no longer available/);
  });

  it("expired holds free the slot and late payment re-acquires it if still free", async () => {
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    now += 16 * 60_000;
    expect(await expireHolds(deps)).toBe(1);
    expect(deps.repo.lockCount()).toBe(0);
    const b = await confirmDeposit(deps, res.bookingId);
    expect(b.status).toBe("confirmed");
    expect(deps.repo.lockCount()).toBeGreaterThan(0);
  });

  it("late payment for a slot taken by someone else is refunded", async () => {
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    now += 16 * 60_000;
    // another customer books the same time (lazy expiry frees it)
    const other = await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    expect(other.bookingId).not.toBe(res.bookingId);
    const b = await confirmDeposit(deps, res.bookingId);
    expect(b.status).toBe("cancelled");
    expect(b.depositStatus).toBe("refunded");
    expect(deps.payments.refunds).toContain(res.bookingId);
  });
});

describe("no-deposit services", () => {
  it("confirm immediately and redirect to the manage page", async () => {
    await deps.repo.updateService(service.id, { depositType: "none", depositValue: 0 });
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z")));
    expect(res.redirectTo).toMatch(/^\/b\//);
    expect((await deps.repo.getBooking(res.bookingId))!.status).toBe("confirmed");
  });
});

describe("recurring", () => {
  it("previews conflicts, books the series, deposit only on the first", async () => {
    // Existing booking on the 3rd occurrence (Jan 19, 9:00)
    await deps.repo.updateService(service.id, { depositType: "none", depositValue: 0 });
    await requestBooking(deps, req(at("2027-01-19T14:00:00Z")));
    await deps.repo.updateService(service.id, { depositType: "percent", depositValue: 20 });

    const preview = await previewSeries(deps, { business, service: (await deps.repo.getService(service.id))!, staff }, at("2027-01-05T14:00:00Z"), 1);
    expect(preview.occurrences[0].available).toBe(true);
    expect(preview.occurrences.find((o) => o.localDate === "2027-01-19")!.available).toBe(false);

    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z"), { recurrence: { intervalWeeks: 1 } }));
    expect(res.skippedDates).toEqual(["2027-01-19"]);
    const first = (await deps.repo.getBooking(res.bookingId))!;
    const all = await deps.repo.listBookings({ seriesId: first.seriesId });
    expect(all.length).toBe(preview.occurrences.length - 1);
    expect(all.filter((b) => b.depositCents > 0)).toHaveLength(1);
    expect(all.every((b) => b.status === "pending")).toBe(true);

    await confirmDeposit(deps, res.bookingId);
    const after = await deps.repo.listBookings({ seriesId: first.seriesId });
    expect(after.every((b) => b.status === "confirmed")).toBe(true);
  });

  it("cancel 'this and following' ends the series", async () => {
    await deps.repo.updateService(service.id, { depositType: "none", depositValue: 0 });
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z"), { recurrence: { intervalWeeks: 2, count: 4 } }));
    const first = (await deps.repo.getBooking(res.bookingId))!;
    const all = await deps.repo.listBookings({ seriesId: first.seriesId });
    expect(all).toHaveLength(4);
    await cancelBooking(deps, all[2].id, { actor: "customer", scope: "following" });
    const after = await deps.repo.listBookings({ seriesId: first.seriesId });
    expect(after.map((b) => b.status)).toEqual(["confirmed", "confirmed", "cancelled", "cancelled"]);
    expect((await deps.repo.getSeries(first.seriesId!))!.untilDate).toBe("2027-02-01");
  });

  it("materializeSeries extends the horizon over time", async () => {
    await deps.repo.updateService(service.id, { depositType: "none", depositValue: 0 });
    const res = await requestBooking(deps, req(at("2027-01-05T14:00:00Z"), { recurrence: { intervalWeeks: 1 } }));
    const seriesId = (await deps.repo.getBooking(res.bookingId))!.seriesId!;
    const before = (await deps.repo.listBookings({ seriesId })).length;
    // horizon moves from Mar 30 to Apr 13 -> adds Apr 6 and Apr 13
    now += 15 * 24 * 60 * 60_000;
    expect(await materializeSeries(deps)).toBe(2);
    expect((await deps.repo.listBookings({ seriesId })).length).toBe(before + 2);
  });

  it("rejects recurring for services that don't allow it", async () => {
    await deps.repo.updateService(service.id, { allowRecurring: false });
    await expect(requestBooking(deps, req(at("2027-01-05T14:00:00Z"), { recurrence: { intervalWeeks: 1 } }))).rejects.toThrow(/recurring/);
  });
});

describe("cancellation policy", () => {
  async function paidBooking() {
    const res = await requestBooking(deps, req(at("2027-01-07T14:00:00Z")));
    return confirmDeposit(deps, res.bookingId);
  }

  it("refunds when the customer cancels early enough", async () => {
    const b = await paidBooking();
    const [c] = await cancelBooking(deps, b.id, { actor: "customer" });
    expect(c.depositStatus).toBe("refunded");
    expect(deps.repo.lockCount()).toBe(0);
  });

  it("forfeits when the customer cancels late", async () => {
    const b = await paidBooking();
    now = Date.parse("2027-01-07T00:00:00Z"); // 14h before
    const [c] = await cancelBooking(deps, b.id, { actor: "customer" });
    expect(c.depositStatus).toBe("forfeited");
  });

  it("always refunds when the owner cancels", async () => {
    const b = await paidBooking();
    now = Date.parse("2027-01-07T13:00:00Z");
    const [c] = await cancelBooking(deps, b.id, { actor: "owner" });
    expect(c.depositStatus).toBe("refunded");
  });

  it("no-show forfeits the deposit", async () => {
    const b = await paidBooking();
    const n = await setOutcome(deps, b.id, "no_show");
    expect(n.status).toBe("no_show");
    expect(n.depositStatus).toBe("forfeited");
  });
});
