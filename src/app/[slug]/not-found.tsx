import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <h1 className="text-xl font-semibold">Booking page not found</h1>
      <p className="mt-2 text-zinc-600">Check the link, or ask the business for their booking page address.</p>
      <Link href="/" className="mt-6 inline-block text-brand-600 underline">Go home</Link>
    </main>
  );
}
