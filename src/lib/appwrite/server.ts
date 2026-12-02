import "server-only";
import { Client, TablesDB, Users } from "node-appwrite";

/**
 * Server-side Appwrite access with the API key.
 *
 * Keep ALL Appwrite calls behind `src/lib/appwrite/*` so moving from
 * Appwrite Cloud to self-hosted is just a change of APPWRITE_ENDPOINT
 * (and re-running `npm run setup:appwrite` against the new instance).
 */
function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

export const DATABASE_ID = process.env.APPWRITE_DATABASE_ID ?? "scheduler";

export const TABLES = {
  businesses: "businesses",
  services: "services",
  staff: "staff",
  availabilityRules: "availability_rules",
  availabilityExceptions: "availability_exceptions",
  bookingSeries: "booking_series",
  bookings: "bookings",
  slotLocks: "slot_locks",
  calendarConnections: "calendar_connections",
} as const;

export function createAdminClient() {
  const client = new Client()
    .setEndpoint(env("APPWRITE_ENDPOINT"))
    .setProject(env("APPWRITE_PROJECT_ID"))
    .setKey(env("APPWRITE_API_KEY"));
  return {
    tables: new TablesDB(client),
    users: new Users(client),
  };
}
