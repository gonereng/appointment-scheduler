import { DateTime } from "luxon";
import { blockedInterval, localMinutesToUtcMs, overlaps } from "./slots";
import type { Interval, ServiceTiming } from "./types";

/**
 * A recurring booking series, e.g. "every 2 weeks on Tuesday at 09:00".
 *
 * MVP supports "every N weeks" only (N = 1..4). In practice service
 * businesses (cleaners, tutors) say "monthly" but mean "every 4 weeks",
 * which keeps the weekday stable. True calendar-monthly can come later.
 *
 * The series is anchored to LOCAL wall time, so 09:00 stays 09:00 across
 * DST changes.
 */
export interface RecurrenceRule {
  intervalWeeks: 1 | 2 | 3 | 4;
  /** Local date of the first occurrence (YYYY-MM-DD). */
  startDate: string;
  /** Minutes since local midnight. */
  startMin: number;
  /** Optional last local date, inclusive. */
  untilDate?: string;
  /** Optional cap on total occurrences (counted from startDate). */
  count?: number;
}

export interface Occurrence {
  /** 0-based index within the series (stable; used in booking IDs). */
  index: number;
  localDate: string;
  start: string; // UTC ISO
  end: string; // UTC ISO
  blocked: Interval;
}

export const MAX_INTERVAL_WEEKS = 4;

/**
 * Expand a series into concrete occurrences whose local date falls within
 * [fromDate, toDate]. Use a rolling horizon (e.g. 12 weeks) and let a cron
 * job materialize further occurrences over time.
 */
export function expandSeries(
  rule: RecurrenceRule,
  service: ServiceTiming,
  timezone: string,
  fromDate: string,
  toDate: string,
): Occurrence[] {
  if (rule.intervalWeeks < 1 || rule.intervalWeeks > MAX_INTERVAL_WEEKS) {
    throw new Error(`intervalWeeks must be 1..${MAX_INTERVAL_WEEKS}`);
  }
  const out: Occurrence[] = [];
  const first = DateTime.fromISO(rule.startDate, { zone: timezone });
  const from = DateTime.fromISO(fromDate, { zone: timezone });
  const to = DateTime.fromISO(toDate, { zone: timezone });
  const until = rule.untilDate
    ? DateTime.fromISO(rule.untilDate, { zone: timezone })
    : null;

  // Jump close to `from` instead of iterating from the very first occurrence.
  let index = 0;
  if (from > first) {
    const weeks = Math.floor(from.diff(first, "weeks").weeks);
    index = Math.max(0, Math.floor(weeks / rule.intervalWeeks));
  }

  for (; ; index++) {
    if (rule.count !== undefined && index >= rule.count) break;
    const day = first.plus({ weeks: index * rule.intervalWeeks });
    if (day > to) break;
    if (until && day > until) break;
    if (day < from) continue;

    const localDate = day.toISODate()!;
    const startMs = localMinutesToUtcMs(localDate, rule.startMin, timezone);
    const endMs = startMs + service.durationMin * 60_000;
    out.push({
      index,
      localDate,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
      blocked: blockedInterval(startMs, service),
    });
  }
  return out;
}

export interface SeriesConflictReport {
  available: Occurrence[];
  conflicts: Occurrence[];
}

/**
 * Split occurrences into free vs. conflicting against busy time.
 *
 * Booking policy (MVP): the FIRST occurrence must be free; later conflicts
 * are shown to the customer and skipped, and the owner is notified so they
 * can arrange an alternative.
 */
export function checkSeriesConflicts(
  occurrences: Occurrence[],
  busy: Interval[],
  isWithinWorkingHours: (o: Occurrence) => boolean = () => true,
): SeriesConflictReport {
  const available: Occurrence[] = [];
  const conflicts: Occurrence[] = [];
  for (const o of occurrences) {
    const clash =
      !isWithinWorkingHours(o) || busy.some((b) => overlaps(b, o.blocked));
    (clash ? conflicts : available).push(o);
  }
  return { available, conflicts };
}
