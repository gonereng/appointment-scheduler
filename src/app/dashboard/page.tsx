import { Suspense } from "react";
import Link from "next/link";
import { DateTime } from "luxon";
import { requireBusiness } from "@/lib/auth";
import { loadDeps } from "@/lib/data/server";
import { depositLabel, statusLabel } from "@/lib/booking/present";
import { formatMoney, formatTime } from "@/lib/format";
import { Badge, Button, Card, PageSkeleton, cx } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import type { Booking } from "@/lib/data/types";
import { ownerCancelBookingAction, setOutcomeAction } from "./actions";

export default function BookingsPage(props: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ searchParams }: PageProps<"/dashboard">) {
  const sp = await searchParams;
  const view = sp.view === "past" ? "past" : "upcoming";
  const deps = await loadDeps();
  const business = await requireBusiness();
  const tz = business.timezone;
  const now = deps.now();

  const [all, services, staff] = await Promise.all([
    deps.repo.listBookings({ businessId: business.id }),
    deps.repo.listServices(business.id),
    deps.repo.listStaff(business.id),
  ]);
  const visible = all.filter((b) =>
    view === "upcoming"
      ? Date.parse(b.endUtc) >= now && ["pending", "confirmed"].includes(b.status)
      : Date.parse(b.endUtc) < now || !["pending", "confirmed"].includes(b.status),
  );
  if (view === "past") visible.reverse();

  const byDay = new Map<string, Booking[]>();
  for (const b of visible) {
    const d = DateTime.fromISO(b.startUtc, { zone: tz }).toISODate()!;
    byDay.set(d, [...(byDay.get(d) ?? []), b]);
  }
  const serviceName = new Map(services.map((s) => [s.id, s.name]));
  const staffName = new Map(staff.map((s) => [s.id, s.name]));

  const weekEnd = now + 7 * 864e5;
  const thisWeek = all.filter((b) => b.status === "confirmed" && Date.parse(b.startUtc) >= now && Date.parse(b.startUtc) < weekEnd);
  const depositsHeld = all.filter((b) => b.depositStatus === "paid" && ["confirmed"].includes(b.status)).reduce((s, b) => s + b.depositCents, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bookings</h1>
          <p className="text-sm text-zinc-500">{business.name} · times in {tz}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-zinc-100 p-1 text-sm">
          {(["upcoming", "past"] as const).map((v) => (
            <Link
              key={v}
              href={v === "upcoming" ? "/dashboard" : "/dashboard?view=past"}
              aria-current={view === v ? "page" : undefined}
              className={cx("rounded-md px-3 py-1 capitalize", view === v ? "bg-white shadow-sm" : "text-zinc-600")}
            >
              {v === "past" ? "Past & cancelled" : "Upcoming"}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Next 7 days" value={`${thisWeek.length} appointments`} />
        <Stat label="Expected revenue (7 days)" value={formatMoney(thisWeek.reduce((s, b) => s + b.priceCents, 0), business.currency)} />
        <Stat label="Deposits on upcoming bookings" value={formatMoney(depositsHeld, business.currency)} />
      </div>

      {byDay.size === 0 && (
        <Card className="text-center text-sm text-zinc-500">
          {view === "upcoming" ? (
            <>No upcoming bookings. Share your <Link className="text-brand-600 underline" href={`/${business.slug}`}>booking page</Link> to get started.</>
          ) : "Nothing here yet."}
        </Card>
      )}

      {[...byDay].map(([day, bookings]) => (
        <section key={day} className="space-y-2">
          <h2 className="text-sm font-semibold text-zinc-500">{DateTime.fromISO(day, { zone: tz }).toFormat("cccc, LLLL d")}</h2>
          <Card className="divide-y divide-zinc-100 p-0">
            {bookings.map((b) => {
              const st = statusLabel[b.status];
              const started = Date.parse(b.startUtc) <= now;
              const active = b.status === "confirmed" || b.status === "pending";
              return (
                <div key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
                  <div className="w-36 text-sm">
                    <div className="font-medium">{formatTime(b.startUtc, tz)} – {formatTime(b.endUtc, tz)}</div>
                    <div className="text-zinc-500">{staffName.get(b.staffId) ?? "—"}</div>
                  </div>
                  <div className="min-w-48 flex-1 text-sm">
                    <div className="font-medium">{b.customer.name} <span className="font-normal text-zinc-500">· {serviceName.get(b.serviceId)}</span></div>
                    <div className="text-zinc-500">
                      <a className="hover:underline" href={`mailto:${b.customer.email}`}>{b.customer.email}</a>
                      {b.customer.phone && <> · {b.customer.phone}</>}
                    </div>
                    {b.customer.notes && <div className="mt-1 text-zinc-600">“{b.customer.notes}”</div>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge color={st.color}>{st.label}</Badge>
                    {b.seriesId && <Badge color="blue">Recurring</Badge>}
                    {b.depositCents > 0 && (
                      <Badge color={b.depositStatus === "paid" ? "green" : "gray"}>
                        {depositLabel[b.depositStatus]} {formatMoney(b.depositCents, business.currency)}
                      </Badge>
                    )}
                  </div>
                  {active && (
                    <div className="flex gap-1">
                      {started && b.status === "confirmed" && (
                        <>
                          <form action={setOutcomeAction.bind(null, b.id, "completed")}><Button variant="secondary" className="px-3 py-1.5">Done</Button></form>
                          <form action={setOutcomeAction.bind(null, b.id, "no_show")}><Button variant="secondary" className="px-3 py-1.5">No-show</Button></form>
                        </>
                      )}
                      <form action={ownerCancelBookingAction.bind(null, b.id, "one")}>
                        <ConfirmButton
                          variant="danger"
                          className="px-3 py-1.5"
                          message={`Cancel ${b.customer.name}'s appointment?${b.depositStatus === "paid" ? " Their deposit will be refunded." : ""} The customer will be emailed.`}
                        >
                          Cancel
                        </ConfirmButton>
                      </form>
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
        </section>
      ))}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-1 text-lg font-semibold">{value}</div>
    </Card>
  );
}
