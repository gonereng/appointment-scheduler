// Creates the database, tables, columns and indexes in Appwrite.
// Idempotent: existing tables/columns/indexes are skipped.
//
//   npm run setup:appwrite      (reads .env.local)
//
// Works against Appwrite Cloud and self-hosted (>= 1.8, TablesDB API).
import { Client, TablesDB, TablesDBIndexType as Idx } from "node-appwrite";

const {
  APPWRITE_ENDPOINT,
  APPWRITE_PROJECT_ID,
  APPWRITE_API_KEY,
  APPWRITE_DATABASE_ID = "scheduler",
} = process.env;

if (!APPWRITE_ENDPOINT || !APPWRITE_PROJECT_ID || !APPWRITE_API_KEY) {
  console.error("Missing APPWRITE_ENDPOINT / APPWRITE_PROJECT_ID / APPWRITE_API_KEY");
  process.exit(1);
}

const client = new Client()
  .setEndpoint(APPWRITE_ENDPOINT)
  .setProject(APPWRITE_PROJECT_ID)
  .setKey(APPWRITE_API_KEY);
const db = new TablesDB(client);
const databaseId = APPWRITE_DATABASE_ID;

// --- column helpers -------------------------------------------------------
const varchar = (key, size, required = false, extra = {}) => ({ kind: "varchar", key, size, required, ...extra });
const text = (key, required = false) => ({ kind: "text", key, required });
const int = (key, required = false, extra = {}) => ({ kind: "int", key, required, ...extra });
const bool = (key, xdefault = false) => ({ kind: "bool", key, required: false, xdefault });
const datetime = (key, required = false) => ({ kind: "datetime", key, required });
const enumCol = (key, elements, required = false, xdefault) => ({ kind: "enum", key, elements, required, xdefault });

// All tables are server-only (no client permissions). The Next.js server
// reads/writes with an API key and enforces ownership itself. Public booking
// pages are rendered server-side, so no table needs public read access.
const schema = [
  {
    id: "businesses",
    columns: [
      varchar("ownerId", 36, true),
      varchar("slug", 64, true),
      varchar("name", 120, true),
      varchar("timezone", 64, true),
      varchar("currency", 3, true),
      varchar("logoFileId", 36),
      text("description"),
      varchar("stripeAccountId", 64),
      bool("stripeChargesEnabled"),
      int("cancelPolicyHours", false, { min: 0, max: 720, xdefault: 24 }),
      int("minNoticeMin", false, { min: 0, xdefault: 120 }),
      int("maxAdvanceDays", false, { min: 1, max: 365, xdefault: 60 }),
      enumCol("plan", ["free", "solo", "team"], false, "free"),
    ],
    indexes: [
      { key: "slug_unique", type: Idx.Unique, columns: ["slug"] },
      { key: "owner", type: Idx.Key, columns: ["ownerId"] },
    ],
  },
  {
    id: "services",
    columns: [
      varchar("businessId", 36, true),
      varchar("name", 120, true),
      text("description"),
      int("durationMin", true, { min: 15, max: 720 }),
      int("bufferBeforeMin", false, { min: 0, xdefault: 0 }),
      int("bufferAfterMin", false, { min: 0, xdefault: 0 }),
      int("priceCents", true, { min: 0 }),
      enumCol("depositType", ["none", "fixed", "percent"], true),
      int("depositValue", false, { min: 0, xdefault: 0 }),
      bool("allowRecurring", false),
      bool("active", true),
      int("sortOrder", false, { xdefault: 0 }),
    ],
    indexes: [{ key: "business", type: Idx.Key, columns: ["businessId"] }],
  },
  {
    id: "staff",
    columns: [
      varchar("businessId", 36, true),
      varchar("userId", 36),
      varchar("name", 120, true),
      varchar("email", 254),
      varchar("serviceIds", 36, false, { array: true }),
      bool("active", true),
    ],
    indexes: [{ key: "business", type: Idx.Key, columns: ["businessId"] }],
  },
  {
    id: "availability_rules",
    columns: [
      varchar("staffId", 36, true),
      int("weekday", true, { min: 1, max: 7 }),
      int("startMin", true, { min: 0, max: 1440 }),
      int("endMin", true, { min: 0, max: 1440 }),
    ],
    indexes: [{ key: "staff", type: Idx.Key, columns: ["staffId"] }],
  },
  {
    id: "availability_exceptions",
    columns: [
      varchar("staffId", 36, true),
      varchar("date", 10, true), // YYYY-MM-DD local
      bool("closed", false),
      text("windowsJson"), // [{startMin,endMin}]
    ],
    indexes: [{ key: "staff_date", type: Idx.Key, columns: ["staffId", "date"] }],
  },
  {
    id: "booking_series",
    columns: [
      varchar("businessId", 36, true),
      varchar("staffId", 36, true),
      varchar("serviceId", 36, true),
      int("intervalWeeks", true, { min: 1, max: 4 }),
      varchar("startDate", 10, true),
      int("startMin", true, { min: 0, max: 1439 }),
      varchar("untilDate", 10),
      int("count", false, { min: 1, max: 520 }),
      varchar("materializedThrough", 10), // last local date with rows created
      enumCol("status", ["active", "cancelled"], false, "active"),
      varchar("customerName", 120, true),
      varchar("customerEmail", 254, true),
      varchar("customerPhone", 32),
      varchar("manageTokenHash", 64, true),
    ],
    indexes: [
      { key: "business", type: Idx.Key, columns: ["businessId"] },
      { key: "status", type: Idx.Key, columns: ["status"] },
    ],
  },
  {
    id: "bookings",
    columns: [
      varchar("businessId", 36, true),
      varchar("staffId", 36, true),
      varchar("serviceId", 36, true),
      varchar("seriesId", 36),
      int("seriesIndex", false, { min: 0 }),
      datetime("startUtc", true),
      datetime("endUtc", true),
      datetime("blockedStartUtc", true),
      datetime("blockedEndUtc", true),
      enumCol(
        "status",
        ["pending", "confirmed", "cancelled", "expired", "completed", "no_show"],
        true,
      ),
      datetime("holdExpiresAt"),
      varchar("customerName", 120, true),
      varchar("customerEmail", 254, true),
      varchar("customerPhone", 32),
      text("customerNotes"),
      int("priceCents", true, { min: 0 }),
      int("depositCents", true, { min: 0 }),
      enumCol("depositStatus", ["none", "pending", "paid", "refunded", "forfeited"], false, "none"),
      varchar("stripeCheckoutSessionId", 128),
      varchar("stripePaymentIntentId", 64),
      varchar("gcalEventId", 128),
      varchar("manageTokenHash", 64, true),
      datetime("reminderSentAt"),
    ],
    indexes: [
      { key: "business_start", type: Idx.Key, columns: ["businessId", "startUtc"] },
      { key: "staff_start", type: Idx.Key, columns: ["staffId", "startUtc"] },
      { key: "status_hold", type: Idx.Key, columns: ["status", "holdExpiresAt"] },
      { key: "series", type: Idx.Key, columns: ["seriesId"] },
      { key: "checkout", type: Idx.Key, columns: ["stripeCheckoutSessionId"] },
      { key: "manage", type: Idx.Key, columns: ["manageTokenHash"] },
    ],
  },
  {
    // Row ID = `${staffId}_${blockIndexBase36}`; see src/lib/scheduling/locks.ts
    id: "slot_locks",
    columns: [varchar("bookingId", 36, true), varchar("staffId", 36, true)],
    indexes: [{ key: "booking", type: Idx.Key, columns: ["bookingId"] }],
  },
  {
    id: "calendar_connections",
    columns: [
      varchar("staffId", 36, true),
      varchar("googleEmail", 254),
      text("refreshTokenEnc"), // AES-GCM encrypted by the app
      varchar("calendarIds", 256, false, { array: true }),
      varchar("writeCalendarId", 256),
    ],
    indexes: [{ key: "staff_unique", type: Idx.Unique, columns: ["staffId"] }],
  },
];

// --- runner ---------------------------------------------------------------
const isConflict = (e) => e?.code === 409;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ensure(label, fn) {
  try {
    await fn();
    console.log(`  + ${label}`);
  } catch (e) {
    if (isConflict(e)) console.log(`  = ${label}`);
    else throw e;
  }
}

async function createColumn(tableId, c) {
  const base = { databaseId, tableId, key: c.key, required: c.required };
  switch (c.kind) {
    case "varchar":
      return db.createVarcharColumn({ ...base, size: c.size, array: c.array ?? false });
    case "text":
      return db.createTextColumn({ ...base });
    case "int":
      return db.createIntegerColumn({
        ...base,
        min: c.min,
        max: c.max,
        xdefault: c.required ? undefined : c.xdefault,
      });
    case "bool":
      return db.createBooleanColumn({ ...base, xdefault: c.xdefault });
    case "datetime":
      return db.createDatetimeColumn({ ...base });
    case "enum":
      return db.createEnumColumn({
        ...base,
        elements: c.elements,
        xdefault: c.required ? undefined : c.xdefault,
      });
    default:
      throw new Error(`Unknown column kind ${c.kind}`);
  }
}

async function waitForColumns(tableId) {
  for (let i = 0; i < 60; i++) {
    const { columns } = await db.listColumns({ databaseId, tableId });
    if (columns.every((c) => c.status === "available")) return;
    const failed = columns.find((c) => c.status === "failed");
    if (failed) throw new Error(`Column ${tableId}.${failed.key} failed`);
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for columns on ${tableId}`);
}

async function main() {
  console.log(`Database ${databaseId}`);
  await ensure(`database ${databaseId}`, () => db.create({ databaseId, name: "Scheduler" }));

  for (const t of schema) {
    console.log(`Table ${t.id}`);
    await ensure(`table ${t.id}`, () =>
      db.createTable({ databaseId, tableId: t.id, name: t.id, permissions: [], rowSecurity: false }),
    );
    for (const c of t.columns) {
      await ensure(`column ${c.key}`, () => createColumn(t.id, c));
    }
    await waitForColumns(t.id);
    for (const ix of t.indexes ?? []) {
      await ensure(`index ${ix.key}`, () =>
        db.createIndex({ databaseId, tableId: t.id, key: ix.key, type: ix.type, columns: ix.columns }),
      );
    }
  }
  console.log("Done.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
