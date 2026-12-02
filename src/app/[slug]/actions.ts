"use server";

import { getDeps } from "@/lib/data";
import { BookingError, requestBooking } from "@/lib/booking/service";
import { bookingRequestSchema } from "@/lib/validation";

export type CreateBookingResult = { ok: true; redirectTo: string } | { ok: false; error: string };

export async function createBookingAction(input: unknown): Promise<CreateBookingResult> {
  const parsed = bookingRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check your details" };
  }
  try {
    const deps = await getDeps();
    const res = await requestBooking(deps, parsed.data);
    return { ok: true, redirectTo: res.redirectTo };
  } catch (e) {
    if (e instanceof BookingError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
