import Link from "next/link";
import { buttonStyles } from "@/components/ui";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-20">
      <p className="text-sm font-medium text-brand-600">For cleaners, tutors, photographers & other service pros</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
        Take deposits. Stop no-shows. Live in 5 minutes.
      </h1>
      <p className="mt-4 max-w-xl text-lg text-zinc-600">
        A simple booking page with services, staff, deposits and recurring appointments, without the $100/month price tag.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/dashboard" className={buttonStyles.primary}>Open the demo dashboard</Link>
        <Link href="/sparkle-cleaning" className={buttonStyles.secondary}>Demo: cleaning company</Link>
        <Link href="/bright-minds" className={buttonStyles.secondary}>Demo: tutor (no deposit)</Link>
      </div>
    </main>
  );
}
