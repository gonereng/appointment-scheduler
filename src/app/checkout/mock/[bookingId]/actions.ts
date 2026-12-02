"use server";

import { redirect } from "next/navigation";
import { getDeps } from "@/lib/data";
import { confirmDeposit } from "@/lib/booking/service";

/** Only allow redirects back into this app. */
function safeRedirect(url: string, appUrl: string): string {
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  if (url.startsWith(appUrl)) return url.slice(appUrl.length) || "/";
  return "/";
}

/** Stands in for Stripe Checkout + the checkout.session.completed webhook. */
export async function mockPayAction(bookingId: string, successUrl: string) {
  const deps = await getDeps();
  if (!deps.mock) throw new Error("Mock checkout is disabled");
  await confirmDeposit(deps, bookingId, { paymentIntentId: `pi_mock_${bookingId}` });
  redirect(safeRedirect(successUrl, deps.appUrl));
}
