"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, inputStyles } from "@/components/ui";
import { WEEKDAYS, minutesToHHMM } from "@/lib/format";
import type { FormState } from "../../actions";

type Action = (prev: FormState, f: FormData) => Promise<FormState>;

export function ProfileForm({
  action, staff, services,
}: {
  action: Action;
  staff: { name: string; email?: string; active: boolean; serviceIds: string[] };
  services: Array<{ id: string; name: string }>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><input name="name" required defaultValue={staff.name} className={inputStyles} /></Field>
        <Field label="Email"><input name="email" type="email" defaultValue={staff.email} className={inputStyles} /></Field>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Services they offer</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {services.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="serviceIds" value={s.id} defaultChecked={staff.serviceIds.includes(s.id)} />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" defaultChecked={staff.active} /> Accepting bookings
      </label>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">Saved.</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
    </form>
  );
}

export function HoursForm({
  action, rules,
}: {
  action: Action;
  rules: Array<{ weekday: number; startMin: number; endMin: number }>;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const initial = Object.fromEntries(WEEKDAYS.map((_, i) => [i + 1, rules.find((r) => r.weekday === i + 1)]));
  const [enabled, setEnabled] = useState<Record<number, boolean>>(
    Object.fromEntries(WEEKDAYS.map((_, i) => [i + 1, !!initial[i + 1]])),
  );
  return (
    <form action={formAction} className="space-y-3">
      <div className="divide-y divide-zinc-100">
        {WEEKDAYS.map((day, i) => {
          const d = i + 1;
          const r = initial[d];
          return (
            <div key={day} className="flex flex-wrap items-center gap-3 py-2">
              <label className="flex w-24 items-center gap-2 text-sm font-medium">
                <input type="checkbox" name={`on-${d}`} checked={enabled[d]} onChange={(e) => setEnabled({ ...enabled, [d]: e.target.checked })} />
                {day}
              </label>
              {enabled[d] ? (
                <div className="flex items-center gap-2 text-sm">
                  <input type="time" step={900} name={`start-${d}`} defaultValue={minutesToHHMM(r?.startMin ?? 540)} aria-label={`${day} start`} className={`${inputStyles} w-32`} />
                  <span>to</span>
                  <input type="time" step={900} name={`end-${d}`} defaultValue={minutesToHHMM(r?.endMin ?? 1020)} aria-label={`${day} end`} className={`${inputStyles} w-32`} />
                </div>
              ) : (
                <span className="text-sm text-zinc-400">Unavailable</span>
              )}
            </div>
          );
        })}
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.ok && <Alert tone="success">Hours saved.</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save hours"}</Button>
    </form>
  );
}

export function ExceptionForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [kind, setKind] = useState<"closed" | "hours">("closed");
  return (
    <form action={formAction} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Date"><input type="date" name="date" required className={inputStyles} /></Field>
        <Field label="Type">
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as "closed" | "hours")} className={inputStyles}>
            <option value="closed">Day off</option>
            <option value="hours">Different hours</option>
          </select>
        </Field>
        {kind === "hours" && (
          <>
            <Field label="From"><input type="time" step={900} name="start" defaultValue="09:00" className={inputStyles} /></Field>
            <Field label="To"><input type="time" step={900} name="end" defaultValue="13:00" className={inputStyles} /></Field>
          </>
        )}
        <Button type="submit" variant="secondary" disabled={pending}>Add</Button>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
    </form>
  );
}
