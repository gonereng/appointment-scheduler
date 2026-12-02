import { Suspense } from "react";
import { DateTime } from "luxon";
import { notFound } from "next/navigation";
import { loadDeps } from "@/lib/data/server";
import { Card, PageSkeleton } from "@/components/ui";

export const metadata = { title: "Emails" };

export default function OutboxPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}

/** Renders URLs in email text as links (app-relative links stay in this tab). */
function Linkified({ text, appUrl }: { text: string; appUrl: string }) {
  return text.split(/(https?:\/\/\S+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? (
      <a key={i} className="text-brand-600 underline" href={part.startsWith(appUrl) ? part.slice(appUrl.length) : part}>
        {part}
      </a>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

async function Content() {
  const deps = await loadDeps();
  if (!deps.mock) notFound();
  const outbox = deps.mock.notifier.outbox;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Emails (demo outbox)</h1>
        <p className="text-sm text-zinc-500">Emails that would have been sent. Use the links to open a customer&apos;s manage-booking page.</p>
      </div>
      {outbox.length === 0 && <Card className="text-sm text-zinc-500">No emails yet. Make a booking on your booking page.</Card>}
      {outbox.map((e) => (
        <Card key={e.id} className="space-y-2">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="font-medium">{e.subject}</span>
            <span className="text-zinc-500">to {e.to} · {DateTime.fromISO(e.sentAt).toRelative()}</span>
          </div>
          <pre className="whitespace-pre-wrap font-sans text-sm text-zinc-700"><Linkified text={e.text} appUrl={deps.appUrl} /></pre>
        </Card>
      ))}
    </div>
  );
}
