import { DateTime } from "luxon";
import type { MockRepo } from "./mock-repo";
import {
  confirmDeposit,
  getAvailability,
  requestBooking,
  type Deps,
} from "@/lib/booking/service";
import type { Weekday } from "@/lib/scheduling/types";

export const DEMO_OWNER_ID = "demo-owner";

const h = (hours: number) => hours * 60;
const weekdays = (days: Weekday[], start: number, end: number) =>
  days.map((weekday) => ({ weekday, startMin: h(start), endMin: h(end) }));

/** Demo data: a cleaning company (deposits, recurring) and a tutor (no deposit). */
export async function seedDemoData(repo: MockRepo, deps: Deps) {
  // --- Sparkle Cleaning ------------------------------------------------------
  const sparkle = await repo.createBusiness({
    ownerId: DEMO_OWNER_ID,
    slug: "sparkle-cleaning",
    name: "Sparkle Cleaning Co.",
    timezone: "America/New_York",
    currency: "usd",
    description: "Reliable home cleaning in Brooklyn & Queens. Bring nothing, we've got the supplies.",
    stripeAccountId: "acct_mock_sparkle",
    stripeChargesEnabled: true,
    cancelPolicyHours: 24,
    minNoticeMin: 120,
    maxAdvanceDays: 60,
    plan: "free",
  });
  const standard = await repo.createService({
    businessId: sparkle.id,
    name: "Standard clean",
    description: "Kitchen, bathrooms, dusting, floors. Ideal for regular upkeep.",
    durationMin: 120,
    bufferBeforeMin: 0,
    bufferAfterMin: 30,
    priceCents: 12000,
    depositType: "percent",
    depositValue: 25,
    allowRecurring: true,
    active: true,
    sortOrder: 1,
  });
  const deep = await repo.createService({
    businessId: sparkle.id,
    name: "Deep clean",
    description: "Everything in Standard plus inside appliances, baseboards and windows.",
    durationMin: 240,
    bufferBeforeMin: 0,
    bufferAfterMin: 30,
    priceCents: 26000,
    depositType: "fixed",
    depositValue: 5000,
    allowRecurring: false,
    active: true,
    sortOrder: 2,
  });
  await repo.createService({
    businessId: sparkle.id,
    name: "Move-out clean",
    description: "Get your security deposit back. Empty homes only.",
    durationMin: 300,
    bufferBeforeMin: 0,
    bufferAfterMin: 30,
    priceCents: 35000,
    depositType: "fixed",
    depositValue: 10000,
    allowRecurring: false,
    active: true,
    sortOrder: 3,
  });
  const maria = await repo.createStaff({
    businessId: sparkle.id,
    name: "Maria Lopez",
    email: "maria@example.com",
    serviceIds: [],
    active: true,
  });
  const james = await repo.createStaff({
    businessId: sparkle.id,
    name: "James Chen",
    email: "james@example.com",
    serviceIds: [standard.id, deep.id],
    active: true,
  });
  const services = await repo.listServices(sparkle.id);
  await repo.updateStaff(maria.id, { serviceIds: services.map((s) => s.id) });
  await repo.replaceRules(maria.id, weekdays([1, 2, 3, 4, 5], 8, 17));
  await repo.replaceRules(james.id, weekdays([2, 3, 4, 5, 6], 9, 18));

  // --- Bright Minds Tutoring (no deposits) ------------------------------------
  const tutor = await repo.createBusiness({
    ownerId: "demo-owner-2",
    slug: "bright-minds",
    name: "Bright Minds Tutoring",
    timezone: "America/Los_Angeles",
    currency: "usd",
    description: "Math and science tutoring, grades 6–12.",
    stripeChargesEnabled: false,
    cancelPolicyHours: 12,
    minNoticeMin: 60,
    maxAdvanceDays: 30,
    plan: "free",
  });
  const lesson = await repo.createService({
    businessId: tutor.id,
    name: "1:1 lesson",
    durationMin: 60,
    bufferBeforeMin: 0,
    bufferAfterMin: 15,
    priceCents: 6000,
    depositType: "none",
    depositValue: 0,
    allowRecurring: true,
    active: true,
    sortOrder: 1,
  });
  const ana = await repo.createStaff({
    businessId: tutor.id,
    name: "Ana Rivera",
    serviceIds: [lesson.id],
    active: true,
  });
  await repo.replaceRules(ana.id, weekdays([1, 2, 3, 4], 15, 20));

  // --- Some existing bookings so the dashboard isn't empty --------------------
  const tz = sparkle.timezone;
  const day = (n: number) => DateTime.fromMillis(deps.now(), { zone: tz }).plus({ days: n }).toISODate()!;
  const customers = [
    { name: "Priya Shah", email: "priya@example.com", phone: "555-0101" },
    { name: "Tom Baker", email: "tom@example.com" },
    { name: "Grace Kim", email: "grace@example.com", notes: "Two cats, please keep the door closed." },
  ];
  const book = async (staffId: string, serviceId: string, dayOffset: number, pick: number, i: number, recurring?: 1 | 2) => {
    const ctx = {
      business: sparkle,
      service: (await repo.getService(serviceId))!,
      staff: (await repo.getStaff(staffId))!,
    };
    // find the first day from offset that has slots
    for (let d = dayOffset; d < dayOffset + 7; d++) {
      const slots = await getAvailability(deps, ctx, day(d), day(d));
      const slot = slots[Math.min(pick, slots.length - 1)];
      if (!slot) continue;
      const res = await requestBooking(deps, {
        businessSlug: sparkle.slug,
        serviceId,
        staffId,
        start: slot.start,
        customer: customers[i],
        recurrence: recurring ? { intervalWeeks: recurring } : undefined,
      });
      await confirmDeposit(deps, res.bookingId, { paymentIntentId: `pi_mock_seed_${i}` });
      return;
    }
  };
  await book(maria.id, standard.id, 1, 0, 0, 2);
  await book(james.id, deep.id, 2, 0, 1);
  await book(maria.id, standard.id, 3, 6, 2);
}
