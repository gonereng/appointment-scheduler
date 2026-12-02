"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireBusiness } from "@/lib/auth";
import { getDeps } from "@/lib/data";
import { BookingError, cancelBooking, setOutcome } from "@/lib/booking/service";
import { hhmmToMinutes } from "@/lib/format";
import { LOCK_GRANULARITY_MIN } from "@/lib/scheduling/locks";
import type { Weekday } from "@/lib/scheduling/types";
import { serviceSchema } from "@/lib/validation";

export type FormState = { error?: string; ok?: boolean };

const RESERVED_SLUGS = new Set(["dashboard", "api", "b", "checkout", "login", "signup", "settings", "admin", "_next"]);

async function ctx() {
  const business = await requireBusiness();
  const deps = await getDeps();
  return { business, deps };
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(f.get(k) ?? 0);
const dollarsToCents = (v: string) => Math.round(Number(v || 0) * 100);

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

export async function ownerCancelBookingAction(bookingId: string, scope: "one" | "following") {
  const { business, deps } = await ctx();
  const b = await deps.repo.getBooking(bookingId);
  if (!b || b.businessId !== business.id) return;
  try {
    await cancelBooking(deps, bookingId, { actor: "owner", scope });
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
  }
  revalidatePath("/dashboard");
}

export async function setOutcomeAction(bookingId: string, outcome: "completed" | "no_show") {
  const { business, deps } = await ctx();
  const b = await deps.repo.getBooking(bookingId);
  if (!b || b.businessId !== business.id) return;
  try {
    await setOutcome(deps, bookingId, outcome);
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
  }
  revalidatePath("/dashboard");
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

function parseService(f: FormData) {
  const depositType = str(f, "depositType");
  return serviceSchema.safeParse({
    name: str(f, "name"),
    description: str(f, "description") || undefined,
    durationMin: num(f, "durationMin"),
    bufferBeforeMin: num(f, "bufferBeforeMin"),
    bufferAfterMin: num(f, "bufferAfterMin"),
    priceCents: dollarsToCents(str(f, "price")),
    depositType,
    depositValue:
      depositType === "fixed" ? dollarsToCents(str(f, "depositValue"))
      : depositType === "percent" ? num(f, "depositValue")
      : 0,
    allowRecurring: f.get("allowRecurring") === "on",
    active: f.get("active") === "on",
  });
}

export async function saveServiceAction(serviceId: string | null, _prev: FormState, f: FormData): Promise<FormState> {
  const { business, deps } = await ctx();
  const parsed = parseService(f);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (serviceId) {
    const existing = await deps.repo.getService(serviceId);
    if (!existing || existing.businessId !== business.id) return { error: "Service not found" };
    await deps.repo.updateService(serviceId, parsed.data);
  } else {
    const count = (await deps.repo.listServices(business.id)).length;
    const created = await deps.repo.createService({ ...parsed.data, businessId: business.id, sortOrder: count + 1 });
    // Convenience: a solo business gets the new service assigned automatically.
    const staff = await deps.repo.listStaff(business.id);
    if (staff.length === 1) {
      await deps.repo.updateStaff(staff[0].id, { serviceIds: [...staff[0].serviceIds, created.id] });
    }
  }
  revalidatePath("/dashboard/services");
  return { ok: true };
}

export async function deleteServiceAction(serviceId: string) {
  const { business, deps } = await ctx();
  const s = await deps.repo.getService(serviceId);
  if (!s || s.businessId !== business.id) return;
  const future = await deps.repo.listBookings({
    businessId: business.id, fromUtc: new Date().toISOString(), statuses: ["pending", "confirmed"],
  });
  if (future.some((b) => b.serviceId === serviceId)) {
    // Keep history consistent: deactivate instead of deleting.
    await deps.repo.updateService(serviceId, { active: false });
  } else {
    await deps.repo.deleteService(serviceId);
  }
  revalidatePath("/dashboard/services");
}

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

export async function createStaffAction(_prev: FormState, f: FormData): Promise<FormState> {
  const { business, deps } = await ctx();
  const name = str(f, "name");
  if (!name) return { error: "Name is required" };
  const services = await deps.repo.listServices(business.id);
  const staff = await deps.repo.createStaff({
    businessId: business.id,
    name,
    email: str(f, "email") || undefined,
    serviceIds: services.map((s) => s.id),
    active: true,
  });
  // Sensible default hours: Mon–Fri 9–5.
  await deps.repo.replaceRules(staff.id, ([1, 2, 3, 4, 5] as Weekday[]).map((weekday) => ({ weekday, startMin: 540, endMin: 1020 })));
  redirect(`/dashboard/staff/${staff.id}`);
}

async function ownStaff(staffId: string) {
  const { business, deps } = await ctx();
  const staff = await deps.repo.getStaff(staffId);
  if (!staff || staff.businessId !== business.id) throw new Error("Staff not found");
  return { business, deps, staff };
}

export async function updateStaffAction(staffId: string, _prev: FormState, f: FormData): Promise<FormState> {
  const { deps } = await ownStaff(staffId);
  const name = str(f, "name");
  if (!name) return { error: "Name is required" };
  await deps.repo.updateStaff(staffId, {
    name,
    email: str(f, "email") || undefined,
    active: f.get("active") === "on",
    serviceIds: f.getAll("serviceIds").map(String),
  });
  revalidatePath(`/dashboard/staff/${staffId}`);
  return { ok: true };
}

export async function deleteStaffAction(staffId: string) {
  const { deps } = await ownStaff(staffId);
  const future = await deps.repo.listBookings({
    staffId, fromUtc: new Date().toISOString(), statuses: ["pending", "confirmed"],
  });
  if (future.length) {
    await deps.repo.updateStaff(staffId, { active: false });
  } else {
    await deps.repo.deleteStaff(staffId);
  }
  revalidatePath("/dashboard/staff");
  redirect("/dashboard/staff");
}

export async function saveHoursAction(staffId: string, _prev: FormState, f: FormData): Promise<FormState> {
  const { deps } = await ownStaff(staffId);
  const rules: Array<{ weekday: Weekday; startMin: number; endMin: number }> = [];
  for (let d = 1 as Weekday; d <= 7; d = (d + 1) as Weekday) {
    if (f.get(`on-${d}`) !== "on") continue;
    const startMin = hhmmToMinutes(str(f, `start-${d}`));
    const endMin = hhmmToMinutes(str(f, `end-${d}`));
    if (!(endMin > startMin)) return { error: "End time must be after start time" };
    if (startMin % LOCK_GRANULARITY_MIN || endMin % LOCK_GRANULARITY_MIN) {
      return { error: `Times must be on the quarter hour (:00, :15, :30, :45)` };
    }
    rules.push({ weekday: d, startMin, endMin });
  }
  await deps.repo.replaceRules(staffId, rules);
  revalidatePath(`/dashboard/staff/${staffId}`);
  return { ok: true };
}

const exceptionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
  closed: z.boolean(),
  start: z.string().optional(),
  end: z.string().optional(),
});

export async function addExceptionAction(staffId: string, _prev: FormState, f: FormData): Promise<FormState> {
  const { deps } = await ownStaff(staffId);
  const parsed = exceptionSchema.safeParse({
    date: str(f, "date"),
    closed: f.get("kind") !== "hours",
    start: str(f, "start") || undefined,
    end: str(f, "end") || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { date, closed, start, end } = parsed.data;
  let windows: Array<{ startMin: number; endMin: number }> | undefined;
  if (!closed) {
    if (!start || !end) return { error: "Enter start and end times" };
    const startMin = hhmmToMinutes(start);
    const endMin = hhmmToMinutes(end);
    if (!(endMin > startMin)) return { error: "End time must be after start time" };
    if (startMin % LOCK_GRANULARITY_MIN || endMin % LOCK_GRANULARITY_MIN) {
      return { error: "Times must be on the quarter hour" };
    }
    windows = [{ startMin, endMin }];
  }
  await deps.repo.upsertException({ staffId, date, closed, windows });
  revalidatePath(`/dashboard/staff/${staffId}`);
  return { ok: true };
}

export async function deleteExceptionAction(staffId: string, exceptionId: string) {
  const { deps } = await ownStaff(staffId);
  const ex = (await deps.repo.listExceptions(staffId)).find((e) => e.id === exceptionId);
  if (ex) await deps.repo.deleteException(exceptionId);
  revalidatePath(`/dashboard/staff/${staffId}`);
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const settingsSchema = z.object({
  name: z.string().min(1, "Business name is required").max(120),
  slug: z
    .string()
    .min(3, "URL must be at least 3 characters")
    .max(48)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "URL can use lowercase letters, numbers and dashes")
    .refine((s) => !RESERVED_SLUGS.has(s), "That URL is reserved"),
  description: z.string().max(500).optional(),
  timezone: z.string().refine((tz) => {
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
  }, "Unknown timezone"),
  cancelPolicyHours: z.number().int().min(0).max(720),
  minNoticeMin: z.number().int().min(0).max(60 * 24 * 14),
  maxAdvanceDays: z.number().int().min(1).max(365),
});

export async function saveSettingsAction(_prev: FormState, f: FormData): Promise<FormState> {
  const { business, deps } = await ctx();
  const parsed = settingsSchema.safeParse({
    name: str(f, "name"),
    slug: str(f, "slug").toLowerCase(),
    description: str(f, "description") || undefined,
    timezone: str(f, "timezone"),
    cancelPolicyHours: num(f, "cancelPolicyHours"),
    minNoticeMin: Math.round(num(f, "minNoticeHours") * 60),
    maxAdvanceDays: num(f, "maxAdvanceDays"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  try {
    await deps.repo.updateBusiness(business.id, parsed.data);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/** MOCK: simulates finishing Stripe Connect Express onboarding. */
export async function mockConnectStripeAction() {
  const { business, deps } = await ctx();
  await deps.repo.updateBusiness(business.id, {
    stripeAccountId: business.stripeAccountId ?? `acct_mock_${business.id}`,
    stripeChargesEnabled: !business.stripeChargesEnabled,
  });
  revalidatePath("/dashboard/settings");
}
