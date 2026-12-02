import { NextResponse, type NextRequest } from "next/server";
import { getDeps } from "@/lib/data";
import { BookingError, loadContext, previewSeries } from "@/lib/booking/service";

/** GET ?serviceId&staffId&start=ISO&intervalWeeks=1..4 → occurrences with availability. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/public/[slug]/series-preview">) {
  const { slug } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const interval = Number(sp.get("intervalWeeks"));
  if (![1, 2, 3, 4].includes(interval)) {
    return NextResponse.json({ error: "intervalWeeks must be 1-4" }, { status: 400 });
  }
  try {
    const deps = await getDeps();
    const bctx = await loadContext(deps, slug, sp.get("serviceId") ?? "", sp.get("staffId") ?? "");
    const preview = await previewSeries(deps, bctx, sp.get("start") ?? "", interval as 1 | 2 | 3 | 4);
    return NextResponse.json(preview);
  } catch (e) {
    const msg = e instanceof BookingError ? e.message : "Something went wrong";
    if (!(e instanceof BookingError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: e instanceof BookingError ? 400 : 500 });
  }
}
