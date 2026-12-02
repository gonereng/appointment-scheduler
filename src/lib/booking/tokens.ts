import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Customer "manage booking" links carry a token derived from the booking's
 * manageKey. Nothing secret is stored in the database, and the link can be
 * regenerated for any email (reminders, confirmations after payment).
 */
function secret(): string {
  const s = process.env.MANAGE_TOKEN_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("MANAGE_TOKEN_SECRET must be set in production");
  }
  return "dev-only-manage-secret";
}

export function manageToken(manageKey: string): string {
  return createHmac("sha256", secret()).update(`manage:${manageKey}`).digest("base64url");
}

export function verifyManageToken(manageKey: string, token: string | undefined | null): boolean {
  if (!token) return false;
  const expected = Buffer.from(manageToken(manageKey));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export function managePath(bookingId: string, manageKey: string): string {
  return `/b/${bookingId}?t=${manageToken(manageKey)}`;
}
