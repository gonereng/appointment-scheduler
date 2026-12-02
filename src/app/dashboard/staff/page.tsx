import { Suspense } from "react";
import Link from "next/link";
import { requireBusiness } from "@/lib/auth";
import { loadDeps } from "@/lib/data/server";
import { WEEKDAYS, minutesToHHMM } from "@/lib/format";
import { Badge, Card, PageSkeleton } from "@/components/ui";
import { NewStaffForm } from "./NewStaffForm";

export const metadata = { title: "Staff" };

export default function StaffPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const deps = await loadDeps();
  const business = await requireBusiness();
  const staff = await deps.repo.listStaff(business.id);
  const rules = new Map(await Promise.all(staff.map(async (s) => [s.id, await deps.repo.listRules(s.id)] as const)));
  const services = await deps.repo.listServices(business.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Staff</h1>
        <p className="text-sm text-zinc-500">Customers choose who they book with. Each person has their own hours.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {staff.map((s) => {
          const r = rules.get(s.id) ?? [];
          return (
            <Link key={s.id} href={`/dashboard/staff/${s.id}`} className="block">
              <Card className="h-full transition hover:border-brand-500">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{s.name}</span>
                  {!s.active && <Badge>Inactive</Badge>}
                </div>
                <p className="mt-1 text-sm text-zinc-500">
                  {s.serviceIds.length} of {services.length} services
                </p>
                <p className="mt-2 text-sm text-zinc-600">
                  {r.length
                    ? r.map((x) => `${WEEKDAYS[x.weekday - 1]} ${minutesToHHMM(x.startMin)}–${minutesToHHMM(x.endMin)}`).join(" · ")
                    : <span className="text-amber-700">No working hours set</span>}
                </p>
              </Card>
            </Link>
          );
        })}
      </div>
      <Card>
        <h2 className="mb-3 font-semibold">Add a staff member</h2>
        <NewStaffForm />
      </Card>
    </div>
  );
}
