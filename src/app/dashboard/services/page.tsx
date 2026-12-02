import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { loadDeps } from "@/lib/data/server";
import { formatDuration, formatMoney } from "@/lib/format";
import { depositCents } from "@/lib/validation";
import { Alert, Badge, Card, PageSkeleton } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteServiceAction, saveServiceAction } from "../actions";
import { ServiceForm } from "./ServiceForm";

export const metadata = { title: "Services" };

export default function ServicesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const deps = await loadDeps();
  const business = await requireBusiness();
  const [services, staff] = await Promise.all([deps.repo.listServices(business.id), deps.repo.listStaff(business.id)]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Services</h1>
        <p className="text-sm text-zinc-500">What customers can book. Durations and buffers use 15-minute steps.</p>
      </div>
      {!business.stripeChargesEnabled && (
        <Alert tone="warning">Deposits are switched off until you connect Stripe in Settings. Until then, bookings are confirmed without a deposit.</Alert>
      )}

      {services.map((s) => {
        const deposit = depositCents(s);
        const providers = staff.filter((st) => st.serviceIds.includes(s.id));
        return (
          <Card key={s.id}>
            <details>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 font-medium">
                    {s.name}
                    {!s.active && <Badge>Hidden</Badge>}
                    {s.allowRecurring && <Badge color="blue">Recurring</Badge>}
                  </div>
                  <div className="text-sm text-zinc-500">
                    {formatDuration(s.durationMin)}
                    {s.bufferAfterMin > 0 && ` + ${s.bufferAfterMin} min buffer`} · {formatMoney(s.priceCents, business.currency)}
                    {deposit > 0 && ` · ${formatMoney(deposit, business.currency)} deposit`}
                    {" · "}
                    {providers.length ? providers.map((p) => p.name).join(", ") : <span className="text-amber-700">No staff assigned</span>}
                  </div>
                </div>
                <span className="text-sm font-medium text-brand-600">Edit</span>
              </summary>
              <div className="mt-5 border-t border-zinc-100 pt-5">
                <ServiceForm service={s} action={saveServiceAction.bind(null, s.id)} submitLabel="Save changes" />
                <form action={deleteServiceAction.bind(null, s.id)} className="mt-3">
                  <ConfirmButton variant="ghost" className="px-0 text-red-700" message={`Delete "${s.name}"? If it has upcoming bookings it will be hidden instead.`}>
                    Delete service
                  </ConfirmButton>
                </form>
              </div>
            </details>
          </Card>
        );
      })}

      <Card>
        <h2 className="mb-4 font-semibold">Add a service</h2>
        <ServiceForm action={saveServiceAction.bind(null, null)} submitLabel="Add service" />
      </Card>
    </div>
  );
}
