import "server-only";
import { MockCalendar, MockNotifier, MockPayments } from "@/lib/booking/providers";
import type { Deps } from "@/lib/booking/service";
import { MockRepo } from "./mock-repo";
import { seedDemoData } from "./seed";

export type DataSource = "mock" | "appwrite";

export function dataSource(): DataSource {
  if (process.env.DATA_SOURCE === "appwrite") return "appwrite";
  if (process.env.DATA_SOURCE === "mock") return "mock";
  return process.env.APPWRITE_API_KEY ? "appwrite" : "mock";
}

export interface AppDeps extends Deps {
  /** Present only in mock mode, for the dev outbox / mock checkout. */
  mock?: { notifier: MockNotifier; payments: MockPayments; calendar: MockCalendar };
}

// Survive Next.js dev hot reloads: keep one instance per server process.
const g = globalThis as unknown as { __schedulerDeps?: Promise<AppDeps> };

async function createMockDeps(): Promise<AppDeps> {
  const repo = new MockRepo();
  const payments = new MockPayments();
  const calendar = new MockCalendar();
  const notifier = new MockNotifier();
  const deps: AppDeps = {
    repo,
    payments,
    calendar,
    notifier,
    now: () => Date.now(),
    appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    mock: { notifier, payments, calendar },
  };
  await seedDemoData(repo, deps);
  notifier.outbox.length = 0; // don't show seed emails
  return deps;
}

export function getDeps(): Promise<AppDeps> {
  if (dataSource() === "appwrite") {
    // TODO: AppwriteRepo + StripePayments + GoogleCalendar + AppwriteMessaging
    throw new Error("Appwrite data source is not wired up yet. Set DATA_SOURCE=mock.");
  }
  g.__schedulerDeps ??= createMockDeps();
  return g.__schedulerDeps;
}
