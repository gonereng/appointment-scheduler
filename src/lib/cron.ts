import "server-only";
import { NextResponse, type NextRequest } from "next/server";

/** Cron endpoints require `Authorization: Bearer $CRON_SECRET` when it is set. */
export function cronAuthError(req: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return process.env.NODE_ENV === "production"
      ? NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 })
      : null;
  }
  return req.headers.get("authorization") === `Bearer ${secret}`
    ? null
    : NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
