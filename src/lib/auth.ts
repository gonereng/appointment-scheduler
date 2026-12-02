import "server-only";
import { redirect } from "next/navigation";
import { getDeps } from "@/lib/data";
import { DEMO_OWNER_ID } from "@/lib/data/seed";

/**
 * MOCK AUTH: everyone is the demo owner of "Sparkle Cleaning Co.".
 * Replace with an Appwrite session (cookie) lookup when Appwrite is ready.
 */
export async function getCurrentUser() {
  return { id: DEMO_OWNER_ID, name: "Demo Owner", email: "owner@example.com" };
}

export async function requireBusiness() {
  const user = await getCurrentUser();
  const { repo } = await getDeps();
  const business = await repo.getBusinessByOwner(user.id);
  if (!business) redirect("/");
  return business;
}
