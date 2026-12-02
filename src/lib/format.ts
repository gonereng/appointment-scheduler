import { DateTime } from "luxon";

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatTime(iso: string, tz: string): string {
  return DateTime.fromISO(iso, { zone: tz }).toFormat("h:mm a");
}

export function formatDateTime(iso: string, tz: string): string {
  return DateTime.fromISO(iso, { zone: tz }).toFormat("ccc, LLL d yyyy 'at' h:mm a");
}

export function formatDate(localDate: string, tz: string): string {
  return DateTime.fromISO(localDate, { zone: tz }).toFormat("cccc, LLLL d");
}

/** "09:30" <-> 570 */
export function minutesToHHMM(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
export function hhmmToMinutes(s: string): number {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function tzAbbrev(tz: string, at = DateTime.now()): string {
  return at.setZone(tz).toFormat("ZZZZ");
}
