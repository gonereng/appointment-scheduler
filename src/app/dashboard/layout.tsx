import { Suspense } from "react";
import Link from "next/link";
import { requireBusiness } from "@/lib/auth";
import { loadDeps } from "@/lib/data/server";
import { NavLink } from "./NavLink";

export const metadata = { title: "Dashboard" };

const NAV = [
  ["/dashboard", "Bookings"],
  ["/dashboard/services", "Services"],
  ["/dashboard/staff", "Staff"],
  ["/dashboard/settings", "Settings"],
  ["/dashboard/outbox", "Emails"],
] as const;

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/dashboard" className="font-semibold tracking-tight">Bookwell</Link>
          <nav className="flex flex-wrap gap-1" aria-label="Dashboard">
            {NAV.map(([href, label]) => (
              <Suspense key={href} fallback={<Link href={href} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600">{label}</Link>}>
                <NavLink href={href}>{label}</NavLink>
              </Suspense>
            ))}
          </nav>
          <div className="ml-auto text-sm">
            <Suspense fallback={null}><BookingPageLink /></Suspense>
          </div>
        </div>
      </header>
      <Suspense fallback={null}><MockBanner /></Suspense>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}

async function BookingPageLink() {
  await loadDeps();
  const business = await requireBusiness();
  return (
    <Link href={`/${business.slug}`} target="_blank" className="text-brand-600 hover:underline">
      View booking page ↗
    </Link>
  );
}

async function MockBanner() {
  const deps = await loadDeps();
  if (!deps.mock) return null;
  return (
    <div className="bg-amber-50 px-4 py-2 text-center text-xs text-amber-900">
      Demo mode: in-memory data (resets on server restart), mock payments, calendar and email.
    </div>
  );
}
