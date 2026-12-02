import { NextResponse, type NextRequest } from "next/server";
import { getDeps } from "@/lib/data";
import { materializeSeries } from "@/lib/booking/service";
import { cronAuthError } from "@/lib/cron";

/** Run daily: extends recurring series to the 12-week horizon. */
export async function POST(req: NextRequest) {
  const denied = cronAuthError(req);
  if (denied) return denied;
  const created = await materializeSeries(await getDeps());
  return NextResponse.json({ created });
}
