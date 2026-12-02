import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDeps } from "@/lib/data/server";
import { verifyManageToken } from "@/lib/booking/tokens";
import { isRefundable } from "@/lib/booking/service";
import { depositLabel, statusLabel } from "@/lib/booking/present";
import { formatDateTime, formatDuration, formatMoney, tzAbbrev } from "@/lib/format";
import { Alert, Badge, Card, PageSkeleton } from "@/components/ui";
import { customerCancelAction } from "./actions";
import { CancelForm } from "./CancelForm";

export const metadata = { title: "Your booking" };

export default function ManageBookingPage(props: PageProps<"/b/[bookingId]">) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-12">
      <Suspense fallback={<PageSkeleton />}>
        <Content {...props} />
      </Suspense>
    </main>
  );
}

async function Content({ params, searchParams }: PageProps<"/b/[bookingId]">) {
  const { bookingId } = await params;
  const sp = await searchParams;
  const token = typeof sp.t === "string" ? sp.t : "";
  const deps = await loadDeps();
  const booking = await deps.repo.getBooking(bookingId);
  if (!booking || !verifyManageToken(booking.manageKey, token)) notFound();

  const [business, service, staff] = await Promise.all([
    deps.repo.getBusiness(booking.businessId),
    deps.repo.getService(booking.serviceId),
    deps.repo.getStaff(booking.staffId),
  ]);
  if (!business || !service || !staff) notFound();
  const tz = business.timezone;
  const now = deps.now();

  const series = booking.seriesId ? await deps.repo.getSeries(booking.seriesId) : null;
  const upcomingInSeries = series
    ? (await deps.repo.listBookings({ seriesId: series.id, statuses: ["confirmed", "pending"] }))
        .filter((b) => Date.parse(b.startUtc) > now)
    : [];

  const canCancel =
    (booking.status === "confirmed" || booking.status === "pending") && Date.parse(booking.startUtc) > now;
  const refundNote =
    booking.depositStatus === "paid"
      ? isRefundable(booking, business, now)
        ? `You'll get your ${formatMoney(booking.depositCents, business.currency)} deposit back.`
        : `It's less than ${business.cancelPolicyHours} hours before your appointment, so the ${formatMoney(booking.depositCents, business.currency)} deposit is non-refundable.`
      : "There's no charge to cancel.";
  const st = statusLabel[booking.status];

  return (
    <div className="space-y-5">
      {sp.paid && booking.status === "confirmed" && (
        <Alert tone="success">Deposit received. You&apos;re booked! A confirmation email is on its way.</Alert>
      )}
      {sp.paid && booking.status === "cancelled" && booking.depositStatus === "refunded" && (
        <Alert tone="error">Sorry, that time was taken while you were paying. Your deposit has been refunded.</Alert>
      )}

      {booking.status === "cancelled" && !(sp.paid && booking.depositStatus === "refunded") && (
        <Alert tone="info">
          This appointment is cancelled.
          {booking.depositStatus === "refunded" && " Your deposit is being refunded (usually 5–10 business days)."}
          {booking.depositStatus === "forfeited" && ` It was cancelled less than ${business.cancelPolicyHours} hours before the start, so the deposit is non-refundable.`}{" "}
          <Link className="font-medium underline" href={`/${business.slug}`}>Book a new time</Link>
        </Alert>
      )}

      <Card className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-500">{business.name}</p>
            <h1 className="text-xl font-semibold">{service.name}</h1>
          </div>
          <Badge color={st.color}>{st.label}</Badge>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-zinc-500">When</dt>
          <dd>{formatDateTime(booking.startUtc, tz)} <span className="text-zinc-400">({tzAbbrev(tz)})</span></dd>
          <dt className="text-zinc-500">Length</dt>
          <dd>{formatDuration(service.durationMin)}</dd>
          <dt className="text-zinc-500">With</dt>
          <dd>{staff.name}</dd>
          <dt className="text-zinc-500">Price</dt>
          <dd>
            {formatMoney(booking.priceCents, business.currency)}
            {booking.depositCents > 0 && (
              <span className="text-zinc-500"> · {depositLabel[booking.depositStatus]} ({formatMoney(booking.depositCents, business.currency)}), rest paid in person</span>
            )}
          </dd>
          {series && (
            <>
              <dt className="text-zinc-500">Repeats</dt>
              <dd>Every {series.intervalWeeks === 1 ? "week" : `${series.intervalWeeks} weeks`}{series.status === "cancelled" ? " (ended)" : ""}</dd>
            </>
          )}
        </dl>

        {booking.status === "pending" && (
          <Alert tone="warning">
            We&apos;re waiting for your deposit.{" "}
            {booking.checkoutSessionId && deps.mock && (
              <Link className="font-medium underline" href={`/checkout/mock/${booking.id}?success=${encodeURIComponent(`/b/${booking.id}?t=${token}&paid=1`)}`}>Pay now</Link>
            )}
          </Alert>
        )}

        {canCancel && <CancelForm action={customerCancelAction.bind(null, booking.id, token)} isSeries={!!series} refundNote={refundNote} />}
        {canCancel && (
          <p className="text-xs text-zinc-500">
            Need a different time? Cancel and <Link className="underline" href={`/${business.slug}`}>book again</Link>. Online rescheduling is coming soon.
          </p>
        )}
      </Card>

      {upcomingInSeries.length > 1 && (
        <Card>
          <h2 className="font-semibold">Upcoming in this series</h2>
          <ul className="mt-3 divide-y divide-zinc-100 text-sm">
            {upcomingInSeries.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2">
                <span className={b.id === booking.id ? "font-medium" : ""}>{formatDateTime(b.startUtc, tz)}</span>
                {b.id !== booking.id && (
                  <Link href={`/b/${b.id}?t=${token}`} className="text-brand-600 hover:underline">Manage</Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
