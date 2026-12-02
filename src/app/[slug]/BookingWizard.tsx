"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { DateTime } from "luxon";
import { Alert, Button, Card, Field, cx, inputStyles } from "@/components/ui";
import { formatDuration, formatMoney } from "@/lib/format";
import { createBookingAction } from "./actions";

export interface WizardService {
  id: string;
  name: string;
  description?: string;
  durationMin: number;
  priceCents: number;
  depositCents: number;
  allowRecurring: boolean;
}
export interface WizardStaff {
  id: string;
  name: string;
  serviceIds: string[];
}
export interface WizardBusiness {
  slug: string;
  name: string;
  timezone: string;
  tzLabel: string;
  currency: string;
  cancelPolicyHours: number;
}

type Day = { date: string; slots: Array<{ start: string; label: string }> };
type Availability = { from: string; today: string; hasPrev: boolean; hasNext: boolean; days: Day[] };
type Preview = { occurrences: Array<{ start: string; localDate: string; available: boolean }> };

const REPEAT_OPTIONS = [
  { value: 0, label: "Just once" },
  { value: 1, label: "Every week" },
  { value: 2, label: "Every 2 weeks" },
  { value: 4, label: "Every 4 weeks" },
] as const;

export function BookingWizard({
  business,
  services,
  staff,
}: {
  business: WizardBusiness;
  services: WizardService[];
  staff: WizardStaff[];
}) {
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const staffForService = useMemo(
    () => (serviceId ? staff.filter((s) => s.serviceIds.includes(serviceId)) : []),
    [serviceId, staff],
  );

  function chooseService(id: string) {
    setServiceId(id);
    setStart(null);
    const eligible = staff.filter((s) => s.serviceIds.includes(id));
    setStaffId(eligible.length === 1 ? eligible[0].id : null);
  }

  const step = !service ? 1 : !staffId ? 2 : !start ? 3 : 4;

  return (
    <div className="space-y-4">
      <Steps step={step} />

      <Section
        n={1}
        title="Choose a service"
        done={!!service}
        summary={service && `${service.name} · ${formatDuration(service.durationMin)} · ${formatMoney(service.priceCents, business.currency)}`}
        onEdit={() => { setServiceId(null); setStaffId(null); setStart(null); }}
      >
        <div className="grid gap-3">
          {services.length === 0 && <p className="text-sm text-zinc-500">No services are available for booking yet.</p>}
          {services.map((s) => (
            <button
              key={s.id}
              onClick={() => chooseService(s.id)}
              className="rounded-xl border border-zinc-200 bg-white p-4 text-left transition hover:border-brand-500 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="font-medium">{s.name}</div>
                  {s.description && <p className="mt-1 text-sm text-zinc-600">{s.description}</p>}
                  <p className="mt-2 text-xs text-zinc-500">
                    {formatDuration(s.durationMin)}
                    {s.allowRecurring && " · Can repeat"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-semibold">{formatMoney(s.priceCents, business.currency)}</div>
                  {s.depositCents > 0 && (
                    <div className="text-xs text-zinc-500">{formatMoney(s.depositCents, business.currency)} deposit</div>
                  )}
                </div>
              </div>
            </button>
          ))}
        </div>
      </Section>

      {service && (
        <Section
          n={2}
          title="Who would you like?"
          done={!!staffId}
          summary={staff.find((s) => s.id === staffId)?.name}
          onEdit={staffForService.length > 1 ? () => { setStaffId(null); setStart(null); } : undefined}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {staffForService.map((s) => (
              <button
                key={s.id}
                onClick={() => { setStaffId(s.id); setStart(null); }}
                className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-3 text-left transition hover:border-brand-500"
              >
                <Avatar name={s.name} />
                <span className="font-medium">{s.name}</span>
              </button>
            ))}
          </div>
        </Section>
      )}

      {service && staffId && (
        <Section
          n={3}
          title="Pick a date & time"
          done={!!start}
          summary={start && DateTime.fromISO(start, { zone: business.timezone }).toFormat("cccc, LLL d 'at' h:mm a")}
          onEdit={() => setStart(null)}
        >
          <SlotPicker business={business} serviceId={service.id} staffId={staffId} onPick={setStart} />
        </Section>
      )}

      {service && staffId && start && (
        <Section n={4} title="Your details" done={false}>
          <DetailsForm business={business} service={service} staffId={staffId} start={start} onSlotLost={() => setStart(null)} />
        </Section>
      )}
    </div>
  );
}

function Steps({ step }: { step: number }) {
  const labels = ["Service", "Staff", "Time", "Details"];
  return (
    <ol className="flex gap-2 text-xs" aria-label="Booking progress">
      {labels.map((l, i) => (
        <li
          key={l}
          aria-current={step === i + 1 ? "step" : undefined}
          className={cx(
            "flex-1 rounded-full py-1 text-center font-medium",
            step > i + 1 ? "bg-brand-100 text-brand-700" : step === i + 1 ? "bg-brand-600 text-white" : "bg-zinc-200 text-zinc-500",
          )}
        >
          {l}
        </li>
      ))}
    </ol>
  );
}

function Section({
  n, title, done, summary, onEdit, children,
}: {
  n: number; title: string; done: boolean; summary?: React.ReactNode; onEdit?: () => void; children: React.ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-semibold">
          <span className="mr-2 text-zinc-400">{n}.</span>
          {title}
        </h2>
        {done && onEdit && (
          <button onClick={onEdit} className="text-sm font-medium text-brand-600 hover:underline">Change</button>
        )}
      </div>
      <div className="mt-3">{done ? <p className="text-sm text-zinc-700">{summary}</p> : children}</div>
    </Card>
  );
}

function Avatar({ name }: { name: string }) {
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
      {initials}
    </span>
  );
}

function SlotPicker({
  business, serviceId, staffId, onPick,
}: {
  business: WizardBusiness; serviceId: string; staffId: string; onPick: (start: string) => void;
}) {
  const [from, setFrom] = useState<string | null>(null);
  const [data, setData] = useState<Availability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const requestKey = `${serviceId}|${staffId}|${from ?? ""}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams({ serviceId, staffId, days: "7", ...(from ? { from } : {}) });
    fetch(`/api/public/${business.slug}/availability?${q}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "Could not load times");
        return json as Availability;
      })
      .then((json) => {
        if (cancelled) return;
        setData(json);
        setError(null);
        setSelectedDate((cur) =>
          cur && json.days.some((d) => d.date === cur && d.slots.length)
            ? cur
            : json.days.find((d) => d.slots.length)?.date ?? null,
        );
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoadedKey(requestKey));
    return () => { cancelled = true; };
  }, [business.slug, serviceId, staffId, from, requestKey]);

  const shift = (days: number) => {
    if (!data) return;
    setFrom(DateTime.fromISO(data.from).plus({ days }).toISODate());
  };

  if (error) return <Alert tone="error">{error}</Alert>;
  const day = data?.days.find((d) => d.date === selectedDate);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => shift(-7)} disabled={!data?.hasPrev || loading} aria-label="Previous week">←</Button>
        <span className="text-sm text-zinc-600">
          {data && `${DateTime.fromISO(data.days[0].date).toFormat("LLL d")} – ${DateTime.fromISO(data.days[data.days.length - 1].date).toFormat("LLL d")}`}
        </span>
        <Button variant="ghost" onClick={() => shift(7)} disabled={!data?.hasNext || loading} aria-label="Next week">→</Button>
      </div>

      <div className={cx("grid grid-cols-7 gap-1", loading && "opacity-50")}>
        {data?.days.map((d) => {
          const dt = DateTime.fromISO(d.date);
          const has = d.slots.length > 0;
          return (
            <button
              key={d.date}
              disabled={!has}
              onClick={() => setSelectedDate(d.date)}
              aria-pressed={selectedDate === d.date}
              className={cx(
                "flex flex-col items-center rounded-lg py-2 text-xs transition",
                selectedDate === d.date ? "bg-brand-600 text-white" : has ? "bg-brand-50 text-brand-700 hover:bg-brand-100" : "text-zinc-400",
              )}
            >
              <span>{dt.toFormat("ccc")}</span>
              <span className="text-base font-semibold">{dt.toFormat("d")}</span>
            </button>
          );
        })}
      </div>

      {!loading && data && !data.days.some((d) => d.slots.length) && (
        <p className="text-sm text-zinc-500">No openings this week. Try the next one.</p>
      )}

      {day && day.slots.length > 0 && (
        <div>
          <p className="mb-2 text-sm text-zinc-600">
            {DateTime.fromISO(day.date).toFormat("cccc, LLLL d")} · times in {business.tzLabel}
          </p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {day.slots.map((s) => (
              <button
                key={s.start}
                onClick={() => onPick(s.start)}
                className="rounded-lg border border-zinc-300 bg-white py-2 text-sm font-medium transition hover:border-brand-500 hover:text-brand-700"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function DetailsForm({
  business, service, staffId, start, onSlotLost,
}: {
  business: WizardBusiness; service: WizardService; staffId: string; start: string; onSlotLost: () => void;
}) {
  const [repeat, setRepeat] = useState<number>(0);
  const [fetched, setFetched] = useState<{ key: string; preview: Preview | null } | null>(null);
  const previewKey = `${repeat}|${start}`;
  const preview = repeat && fetched?.key === previewKey ? fetched.preview : null;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!repeat) return;
    let cancelled = false;
    const q = new URLSearchParams({ serviceId: service.id, staffId, start, intervalWeeks: String(repeat) });
    fetch(`/api/public/${business.slug}/series-preview?${q}`)
      .then((r) => r.json())
      .then((json) => !cancelled && setFetched({ key: previewKey, preview: json.error ? null : json }));
    return () => { cancelled = true; };
  }, [repeat, business.slug, service.id, staffId, start, previewKey]);

  const conflicts = preview?.occurrences.filter((o) => !o.available) ?? [];
  const balance = service.priceCents - service.depositCents;

  function submit(form: FormData) {
    setError(null);
    startTransition(async () => {
      const res = await createBookingAction({
        businessSlug: business.slug,
        serviceId: service.id,
        staffId,
        start,
        customer: {
          name: String(form.get("name") ?? ""),
          email: String(form.get("email") ?? ""),
          phone: String(form.get("phone") ?? "") || undefined,
          notes: String(form.get("notes") ?? "") || undefined,
        },
        recurrence: repeat ? { intervalWeeks: repeat } : undefined,
      });
      if (res.ok) {
        window.location.assign(res.redirectTo);
      } else {
        setError(res.error);
        if (/no longer available|just booked/i.test(res.error)) onSlotLost();
      }
    });
  }

  return (
    <form action={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><input name="name" required autoComplete="name" className={inputStyles} /></Field>
        <Field label="Email"><input name="email" type="email" required autoComplete="email" className={inputStyles} /></Field>
        <Field label="Phone (optional)"><input name="phone" type="tel" autoComplete="tel" className={inputStyles} /></Field>
        {service.allowRecurring && (
          <Field label="Repeat">
            <select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} className={inputStyles}>
              {REPEAT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Field>
        )}
      </div>
      <Field label="Notes (optional)" hint="Access instructions, pets, anything we should know.">
        <textarea name="notes" rows={3} className={inputStyles} />
      </Field>

      {preview && (
        <div className="rounded-lg border border-zinc-200 p-3 text-sm">
          <p className="font-medium">
            {preview.occurrences.length - conflicts.length} appointments over the next 12 weeks
          </p>
          {conflicts.length > 0 && (
            <p className="mt-1 text-amber-800">
              Not available on {conflicts.map((c) => DateTime.fromISO(c.localDate).toFormat("LLL d")).join(", ")}. Those dates will be skipped and {business.name} will contact you.
            </p>
          )}
          <p className="mt-1 text-zinc-500">The series keeps going until you cancel it.</p>
        </div>
      )}

      <div className="rounded-lg bg-zinc-50 p-4 text-sm">
        <div className="flex justify-between"><span>{service.name}</span><span>{formatMoney(service.priceCents, business.currency)}</span></div>
        {service.depositCents > 0 ? (
          <>
            <div className="mt-2 flex justify-between font-semibold"><span>Deposit due now</span><span>{formatMoney(service.depositCents, business.currency)}</span></div>
            <div className="flex justify-between text-zinc-600"><span>Pay in person</span><span>{formatMoney(balance, business.currency)}</span></div>
            {repeat > 0 && <p className="mt-2 text-zinc-500">The deposit applies to the first appointment only.</p>}
          </>
        ) : (
          <p className="mt-2 text-zinc-600">Nothing to pay now. Pay in person.</p>
        )}
        <p className="mt-2 text-zinc-500">
          Free cancellation up to {business.cancelPolicyHours} hours before your appointment.
        </p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Booking…" : service.depositCents > 0 ? `Continue to pay ${formatMoney(service.depositCents, business.currency)}` : "Confirm booking"}
      </Button>
    </form>
  );
}
