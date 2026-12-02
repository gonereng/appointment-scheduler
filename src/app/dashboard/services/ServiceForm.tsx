"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, inputStyles } from "@/components/ui";
import type { Service } from "@/lib/data/types";
import type { FormState } from "../actions";

const DURATIONS = Array.from({ length: 48 }, (_, i) => (i + 1) * 15);
const BUFFERS = [0, 15, 30, 45, 60, 90, 120];

const label = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

export function ServiceForm({
  service,
  action,
  submitLabel,
}: {
  service?: Service;
  action: (prev: FormState, f: FormData) => Promise<FormState>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [depositType, setDepositType] = useState(service?.depositType ?? "percent");

  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name"><input name="name" required defaultValue={service?.name} className={inputStyles} /></Field>
        <Field label="Price ($)">
          <input name="price" type="number" min="0" step="0.01" required defaultValue={service ? service.priceCents / 100 : ""} className={inputStyles} />
        </Field>
      </div>
      <Field label="Description (optional)">
        <textarea name="description" rows={2} defaultValue={service?.description} className={inputStyles} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Duration">
          <select name="durationMin" defaultValue={service?.durationMin ?? 60} className={inputStyles}>
            {DURATIONS.map((d) => <option key={d} value={d}>{label(d)}</option>)}
          </select>
        </Field>
        <Field label="Buffer before" hint="Travel or setup time">
          <select name="bufferBeforeMin" defaultValue={service?.bufferBeforeMin ?? 0} className={inputStyles}>
            {BUFFERS.map((d) => <option key={d} value={d}>{d ? label(d) : "None"}</option>)}
          </select>
        </Field>
        <Field label="Buffer after" hint="Cleanup or travel time">
          <select name="bufferAfterMin" defaultValue={service?.bufferAfterMin ?? 0} className={inputStyles}>
            {BUFFERS.map((d) => <option key={d} value={d}>{d ? label(d) : "None"}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Deposit">
          <select name="depositType" value={depositType} onChange={(e) => setDepositType(e.target.value as typeof depositType)} className={inputStyles}>
            <option value="none">No deposit</option>
            <option value="percent">Percentage of price</option>
            <option value="fixed">Fixed amount</option>
          </select>
        </Field>
        {depositType !== "none" && (
          <Field label={depositType === "percent" ? "Deposit (%)" : "Deposit ($)"} hint="The rest is paid in person.">
            <input
              name="depositValue"
              type="number"
              min={depositType === "percent" ? 1 : 0}
              max={depositType === "percent" ? 100 : undefined}
              step={depositType === "percent" ? 1 : 0.01}
              required
              defaultValue={
                service?.depositType === depositType
                  ? depositType === "fixed" ? service.depositValue / 100 : service.depositValue
                  : depositType === "percent" ? 25 : ""
              }
              className={inputStyles}
            />
          </Field>
        )}
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="allowRecurring" defaultChecked={service?.allowRecurring ?? false} />
          Customers can book this as recurring
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={service?.active ?? true} />
          Bookable online
        </label>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">Saved.</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : submitLabel}</Button>
    </form>
  );
}
