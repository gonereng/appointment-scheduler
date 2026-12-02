import { NextResponse, type NextRequest } from "next/server";
import { getDeps } from "@/lib/data";
import { expireHolds } from "@/lib/booking/service";
import { cronAuthError } from "@/lib/cron";

/** Run every 5 minutes (Appwrite scheduled Function → POST here). */
export async function POST(req: NextRequest) {
  const denied = cronAuthError(req);
  if (denied) return denied;
  const expired = await expireHolds(await getDeps());
  return NextResponse.json({ expired });
}
