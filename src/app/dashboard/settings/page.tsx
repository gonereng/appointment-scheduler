import { Suspense } from "react";
import { requireBusiness } from "@/lib/auth";
import { loadDeps } from "@/lib/data/server";
import { Badge, Button, Card, PageSkeleton } from "@/components/ui";
import { mockConnectStripeAction } from "../actions";
import { SettingsForm } from "./SettingsForm";

export const metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const deps = await loadDeps();
  const business = await requireBusiness();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <h2 className="mb-4 font-semibold">Business</h2>
        <SettingsForm business={business} appUrl={deps.appUrl} />
      </Card>
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Payments</h2>
          {business.stripeChargesEnabled ? <Badge color="green">Stripe connected</Badge> : <Badge color="yellow">Not connected</Badge>}
        </div>
        <p className="text-sm text-zinc-600">
          Deposits go straight to your Stripe account. {business.plan === "free" && "On the free plan, a 2% platform fee applies to deposits."}
        </p>
        {deps.mock && (
          <form action={mockConnectStripeAction}>
            <Button variant="secondary">{business.stripeChargesEnabled ? "Disconnect (demo)" : "Connect Stripe (demo)"}</Button>
          </form>
        )}
      </Card>
    </div>
  );
}
