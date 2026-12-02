import { Suspense } from "react";
import { notFound } from "next/navigation";
import { loadDeps } from "@/lib/data/server";
import { effectiveDeposit } from "@/lib/booking/service";
import { tzAbbrev } from "@/lib/format";
import { Alert, PageSkeleton } from "@/components/ui";
import { BookingWizard } from "./BookingWizard";

export default function BookingPage(props: PageProps<"/[slug]">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <Suspense fallback={<PageSkeleton />}>
        <BookingPageContent {...props} />
      </Suspense>
    </main>
  );
}

async function BookingPageContent({ params, searchParams }: PageProps<"/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const { repo } = await loadDeps();
  const business = await repo.getBusinessBySlug(slug);
  if (!business) notFound();

  const [services, staff] = await Promise.all([repo.listServices(business.id), repo.listStaff(business.id)]);
  const activeStaff = staff.filter((s) => s.active);
  const bookable = services.filter((s) => s.active && activeStaff.some((st) => st.serviceIds.includes(s.id)));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{business.name}</h1>
        {business.description && <p className="mt-1 text-zinc-600">{business.description}</p>}
      </header>
      {sp.cancelled && <Alert tone="warning">Payment was cancelled, so your booking wasn&apos;t made. You can pick a time again below.</Alert>}
      <BookingWizard
        business={{
          slug: business.slug,
          name: business.name,
          timezone: business.timezone,
          tzLabel: tzAbbrev(business.timezone),
          currency: business.currency,
          cancelPolicyHours: business.cancelPolicyHours,
        }}
        services={bookable.map((s) => ({
          id: s.id,
          name: s.name,
          description: s.description,
          durationMin: s.durationMin,
          priceCents: s.priceCents,
          depositCents: effectiveDeposit(business, s),
          allowRecurring: s.allowRecurring,
        }))}
        staff={activeStaff.map((s) => ({ id: s.id, name: s.name, serviceIds: s.serviceIds }))}
      />
      <footer className="pt-6 text-center text-xs text-zinc-400">Powered by Bookwell</footer>
    </div>
  );
}
