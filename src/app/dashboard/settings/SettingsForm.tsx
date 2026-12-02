"use client";

import { useActionState } from "react";
import { Alert, Button, Field, inputStyles } from "@/components/ui";
import type { Business } from "@/lib/data/types";
import { saveSettingsAction } from "../actions";

const TIMEZONES = [
  "America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles",
  "America/Anchorage", "Pacific/Honolulu", "America/Toronto", "America/Vancouver", "Europe/London",
  "Europe/Dublin", "Europe/Berlin", "Europe/Paris", "Europe/Madrid", "Australia/Sydney", "Asia/Kolkata",
];

export function SettingsForm({ business, appUrl }: { business: Business; appUrl: string }) {
  const [state, action, pending] = useActionState(saveSettingsAction, {});
  const zones = TIMEZONES.includes(business.timezone) ? TIMEZONES : [business.timezone, ...TIMEZONES];
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name"><input name="name" required defaultValue={business.name} className={inputStyles} /></Field>
        <Field label="Booking page URL" hint={`${appUrl.replace(/^https?:\/\//, "")}/${business.slug}`}>
          <input name="slug" required defaultValue={business.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" className={inputStyles} />
        </Field>
      </div>
      <Field label="Description" hint="Shown at the top of your booking page.">
        <textarea name="description" rows={2} defaultValue={business.description} className={inputStyles} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Timezone">
          <select name="timezone" defaultValue={business.timezone} className={inputStyles}>
            {zones.map((z) => <option key={z}>{z}</option>)}
          </select>
        </Field>
        <Field label="Free cancellation until (hours before)" hint="Later cancellations keep the deposit.">
          <input name="cancelPolicyHours" type="number" min={0} max={720} defaultValue={business.cancelPolicyHours} className={inputStyles} />
        </Field>
        <Field label="Minimum notice (hours)" hint="How soon before an appointment people can book.">
          <input name="minNoticeHours" type="number" min={0} step={0.5} defaultValue={business.minNoticeMin / 60} className={inputStyles} />
        </Field>
        <Field label="Book up to (days ahead)">
          <input name="maxAdvanceDays" type="number" min={1} max={365} defaultValue={business.maxAdvanceDays} className={inputStyles} />
        </Field>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">Settings saved.</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
    </form>
  );
}
