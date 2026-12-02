import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireBusiness } from "@/lib/auth";
import { loadDeps } from "@/lib/data/server";
import { formatDate, minutesToHHMM } from "@/lib/format";
import { Alert, Button, Card, PageSkeleton } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import {
  addExceptionAction,
  deleteExceptionAction,
  deleteStaffAction,
  saveHoursAction,
  updateStaffAction,
} from "../../actions";
import { ExceptionForm, HoursForm, ProfileForm } from "./forms";

export default function StaffDetailPage(props: PageProps<"/dashboard/staff/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}

async function Content({ params }: PageProps<"/dashboard/staff/[id]">) {
  const { id } = await params;
  const deps = await loadDeps();
  const business = await requireBusiness();
  const staff = await deps.repo.getStaff(id);
  if (!staff || staff.businessId !== business.id) notFound();
  const [services, rules, exceptions] = await Promise.all([
    deps.repo.listServices(business.id),
    deps.repo.listRules(id),
    deps.repo.listExceptions(id),
  ]);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/staff" className="text-sm text-brand-600 hover:underline">← Staff</Link>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{staff.name}</h1>
      </div>

      <Card>
        <h2 className="mb-4 font-semibold">Profile</h2>
        <ProfileForm action={updateStaffAction.bind(null, id)} staff={staff} services={services} />
      </Card>

      <Card>
        <h2 className="font-semibold">Weekly hours</h2>
        <p className="mb-3 text-sm text-zinc-500">In {business.timezone}. Appointments must fit inside these hours.</p>
        <HoursForm key={JSON.stringify(rules)} action={saveHoursAction.bind(null, id)} rules={rules} />
      </Card>

      <Card>
        <h2 className="font-semibold">Days off & special hours</h2>
        <p className="mb-3 text-sm text-zinc-500">Override the weekly hours for a specific date.</p>
        <ExceptionForm action={addExceptionAction.bind(null, id)} />
        {exceptions.filter((e) => e.date >= today).length > 0 && (
          <ul className="mt-4 divide-y divide-zinc-100 text-sm">
            {exceptions.filter((e) => e.date >= today).map((e) => (
              <li key={e.id} className="flex items-center justify-between py-2">
                <span>
                  {formatDate(e.date, business.timezone)}:{" "}
                  {e.closed ? "Day off" : e.windows?.map((w) => `${minutesToHHMM(w.startMin)}–${minutesToHHMM(w.endMin)}`).join(", ")}
                </span>
                <form action={deleteExceptionAction.bind(null, id, e.id)}>
                  <Button variant="ghost" className="px-2 py-1 text-red-700">Remove</Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Alert tone="info">
        Google Calendar sync will appear here: connect {staff.name.split(" ")[0]}&apos;s calendar so personal events block booking times and new bookings show up automatically.
      </Alert>

      <form action={deleteStaffAction.bind(null, id)}>
        <ConfirmButton variant="danger" message={`Remove ${staff.name}? If they have upcoming bookings they'll be deactivated instead.`}>
          Remove staff member
        </ConfirmButton>
      </form>
    </div>
  );
}
