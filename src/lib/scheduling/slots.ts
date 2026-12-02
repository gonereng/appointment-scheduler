import { DateTime } from "luxon";
import type {
  AvailabilityException,
  AvailabilityRule,
  Interval,
  Slot,
  SlotQuery,
} from "./types";

const MINUTE = 60_000;

/**
 * Resolve "minutes since local midnight" on a local date to a UTC instant.
 *
 * We build the wall-clock time explicitly (instead of midnight + N minutes)
 * so that DST transitions behave like a human expects: "9:00" stays 9:00 on
 * the day clocks change. Non-existent local times (spring-forward gap) are
 * shifted forward by Luxon.
 */
export function localMinutesToUtcMs(
  date: string,
  minutes: number,
  timezone: string,
): number {
  const [year, month, day] = date.split("-").map(Number);
  // 24:00 (end of day) is valid as an exclusive end; roll to next midnight.
  if (minutes >= 24 * 60) {
    const next = DateTime.fromObject({ year, month, day }, { zone: timezone })
      .plus({ days: 1 })
      .toISODate()!;
    return localMinutesToUtcMs(next, minutes - 24 * 60, timezone);
  }
  return DateTime.fromObject(
    { year, month, day, hour: Math.floor(minutes / 60), minute: minutes % 60 },
    { zone: timezone },
  ).toMillis();
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

/** Working windows (UTC) for a single local date, after exceptions. */
export function windowsForDate(
  date: string,
  timezone: string,
  rules: AvailabilityRule[],
  exceptions: AvailabilityException[] = [],
): Interval[] {
  const exception = exceptions.find((e) => e.date === date);
  if (exception?.closed) return [];

  let local: Array<{ startMin: number; endMin: number }>;
  if (exception?.windows) {
    local = exception.windows;
  } else {
    const weekday = DateTime.fromISO(date, { zone: timezone }).weekday;
    local = rules.filter((r) => r.weekday === weekday);
  }

  return local
    .filter((w) => w.endMin > w.startMin)
    .map((w) => ({
      startMs: localMinutesToUtcMs(date, w.startMin, timezone),
      endMs: localMinutesToUtcMs(date, w.endMin, timezone),
    }));
}

/** Every local date between from and to, inclusive. */
export function eachLocalDate(
  fromDate: string,
  toDate: string,
  timezone: string,
): string[] {
  const out: string[] = [];
  let cursor = DateTime.fromISO(fromDate, { zone: timezone });
  const end = DateTime.fromISO(toDate, { zone: timezone });
  while (cursor <= end) {
    out.push(cursor.toISODate()!);
    cursor = cursor.plus({ days: 1 });
  }
  return out;
}

/** Interval that must be free for an appointment starting at startMs. */
export function blockedInterval(
  startMs: number,
  service: SlotQuery["service"],
): Interval {
  return {
    startMs: startMs - service.bufferBeforeMin * MINUTE,
    endMs: startMs + (service.durationMin + service.bufferAfterMin) * MINUTE,
  };
}

/**
 * Generate bookable slots for ONE staff member.
 *
 * slots = working windows − exceptions − busy (with buffers)
 *         − min notice − beyond max advance
 *
 * Rules:
 * - The appointment itself (without buffers) must fit inside a working window.
 *   Buffers may spill outside the window (e.g. travel time before opening).
 * - The blocked interval (with buffers) must not overlap any busy interval.
 */
export function generateSlots(q: SlotQuery): Slot[] {
  const step = (q.stepMin ?? 15) * MINUTE;
  const duration = q.service.durationMin * MINUTE;
  const earliest = q.nowMs + (q.minNoticeMin ?? 0) * MINUTE;
  const latest =
    q.maxAdvanceDays !== undefined
      ? q.nowMs + q.maxAdvanceDays * 24 * 60 * MINUTE
      : Number.POSITIVE_INFINITY;

  const busy = [...q.busy].sort((a, b) => a.startMs - b.startMs);
  const slots: Slot[] = [];

  for (const date of eachLocalDate(q.fromDate, q.toDate, q.timezone)) {
    const windows = windowsForDate(date, q.timezone, q.rules, q.exceptions);
    for (const w of windows) {
      for (let start = w.startMs; start + duration <= w.endMs; start += step) {
        if (start < earliest || start > latest) continue;
        const blocked = blockedInterval(start, q.service);
        if (busy.some((b) => overlaps(b, blocked))) continue;
        slots.push({
          start: new Date(start).toISOString(),
          end: new Date(start + duration).toISOString(),
          blocked,
        });
      }
    }
  }

  // Windows can overlap if rules overlap; dedupe by start.
  const seen = new Set<string>();
  return slots.filter((s) => (seen.has(s.start) ? false : seen.add(s.start)));
}
