"use server";

import { revalidatePath } from "next/cache";
import { getDeps } from "@/lib/data";
import { BookingError, cancelBooking, type CancelScope } from "@/lib/booking/service";
import { verifyManageToken } from "@/lib/booking/tokens";

export type ManageState = { error?: string; done?: boolean };

export async function customerCancelAction(
  bookingId: string,
  token: string,
  _prev: ManageState,
  form: FormData,
): Promise<ManageState> {
  const deps = await getDeps();
  const booking = await deps.repo.getBooking(bookingId);
  if (!booking || !verifyManageToken(booking.manageKey, token)) return { error: "This link is not valid." };
  const scope: CancelScope = form.get("scope") === "following" ? "following" : "one";
  try {
    await cancelBooking(deps, bookingId, { actor: "customer", scope });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/b/${bookingId}`);
  return { done: true };
}
