import { NextResponse, type NextRequest } from "next/server";
import { DateTime } from "luxon";
import { getDeps } from "@/lib/data";
import { BookingError, getAvailability, loadContext } from "@/lib/booking/service";
import { formatTime } from "@/lib/format";

const MAX_DAYS = 14;

/** GET ?serviceId&staffId&from=YYYY-MM-DD&days=7 → slots grouped by local date. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/public/[slug]/availability">) {
  const { slug } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const serviceId = sp.get("serviceId") ?? "";
  const staffId = sp.get("staffId") ?? "";
  const days = Math.min(Math.max(Number(sp.get("days") ?? 7), 1), MAX_DAYS);
  try {
    const deps = await getDeps();
    const bctx = await loadContext(deps, slug, serviceId, staffId);
    const tz = bctx.business.timezone;
    const today = DateTime.fromMillis(deps.now(), { zone: tz }).toISODate()!;
    const fromParam = sp.get("from");
    const from = fromParam && /^\d{4}-\d{2}-\d{2}$/.test(fromParam) && fromParam > today ? fromParam : today;
    const to = DateTime.fromISO(from, { zone: tz }).plus({ days: days - 1 }).toISODate()!;
    const slots = await getAvailability(deps, bctx, from, to);

    const byDate = new Map<string, Array<{ start: string; label: string }>>();
    for (let d = 0; d < days; d++) {
      byDate.set(DateTime.fromISO(from, { zone: tz }).plus({ days: d }).toISODate()!, []);
    }
    for (const s of slots) {
      const date = DateTime.fromISO(s.start, { zone: tz }).toISODate()!;
      byDate.get(date)?.push({ start: s.start, label: formatTime(s.start, tz) });
    }
    const maxDate = DateTime.fromMillis(deps.now(), { zone: tz }).plus({ days: bctx.business.maxAdvanceDays }).toISODate()!;
    return NextResponse.json({
      from,
      today,
      hasPrev: from > today,
      hasNext: to < maxDate,
      days: [...byDate].map(([date, slots]) => ({ date, slots })),
    });
  } catch (e) {
    const msg = e instanceof BookingError ? e.message : "Something went wrong";
    if (!(e instanceof BookingError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: e instanceof BookingError ? 400 : 500 });
  }
}
