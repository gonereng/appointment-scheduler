import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadDeps } from "@/lib/data/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { Alert, Button, Card, PageSkeleton, buttonStyles } from "@/components/ui";
import { mockPayAction } from "./actions";

export const metadata = { title: "Pay deposit (test mode)" };

export default function MockCheckoutPage(props: PageProps<"/checkout/mock/[bookingId]">) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      <Suspense fallback={<PageSkeleton />}>
        <Content {...props} />
      </Suspense>
    </main>
  );
}

async function Content({ params, searchParams }: PageProps<"/checkout/mock/[bookingId]">) {
  const { bookingId } = await params;
  const sp = await searchParams;
  const deps = await loadDeps();
  if (!deps.mock) notFound();
  const booking = await deps.repo.getBooking(bookingId);
  if (!booking) notFound();
  const [business, service] = await Promise.all([
    deps.repo.getBusiness(booking.businessId),
    deps.repo.getService(booking.serviceId),
  ]);
  if (!business || !service) notFound();

  const success = typeof sp.success === "string" ? sp.success : "/";
  const cancel = typeof sp.cancel === "string" ? sp.cancel : `/${business.slug}`;
  const cancelPath = cancel.startsWith(deps.appUrl) ? cancel.slice(deps.appUrl.length) : cancel;
  const pay = mockPayAction.bind(null, booking.id, success);
  const expired = booking.status === "expired";

  return (
    <Card className="space-y-5">
      <Alert tone="warning">
        <strong>Test checkout.</strong> This page stands in for Stripe Checkout until Stripe is connected. No card is charged.
      </Alert>
      <div>
        <p className="text-sm text-zinc-500">{business.name}</p>
        <h1 className="text-xl font-semibold">Deposit for {service.name}</h1>
        <p className="text-sm text-zinc-600">{formatDateTime(booking.startUtc, business.timezone)}</p>
      </div>
      <div className="flex items-baseline justify-between border-y border-zinc-100 py-4">
        <span className="text-zinc-600">Due now</span>
        <span className="text-2xl font-semibold">{formatMoney(booking.depositCents, business.currency)}</span>
      </div>
      {booking.status === "confirmed" ? (
        <Alert tone="success">This deposit has already been paid.</Alert>
      ) : (
        <>
          {expired && <Alert tone="info">Your 15-minute hold has expired. If the time is still free, paying now will still book it; otherwise you&apos;ll be refunded automatically.</Alert>}
          <form action={pay}>
            <Button type="submit" className="w-full">Pay {formatMoney(booking.depositCents, business.currency)} (test)</Button>
          </form>
        </>
      )}
      <Link href={cancelPath} className={`${buttonStyles.ghost} w-full`}>Cancel and go back</Link>
    </Card>
  );
}
