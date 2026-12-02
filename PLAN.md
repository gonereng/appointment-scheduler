# Appointment Scheduler: Product & Build Plan

A booking page for service businesses (cleaners, tutors, photographers) with
service selection, deposits and calendar sync. No bloat, well under $100/mo.

**Pitch:** take deposits, stop no-shows, live in 5 minutes.

## Decisions (locked)

| Topic | Decision |
|---|---|
| Payments | **Stripe Connect** (Express accounts). Deposits go straight to the business; we take an `application_fee_amount` on the free plan. |
| Balance | **Deposit online, rest paid in person.** No saved cards / SetupIntents in the MVP. |
| Recurring | **In the MVP.** "Every N weeks" (N = 1..4) series, anchored to local wall time. |
| Backend | **Appwrite Cloud** now, **self-hosted** later. All Appwrite calls go through `src/lib/appwrite/*`; schema lives in `scripts/setup-appwrite.mjs` so it can be replayed on any instance. |
| Staff choice | Customer picks a specific staff member. **No "anyone available" round-robin in the MVP.** |
| Frontend | Next.js (App Router), Tailwind. Server components and server actions talk to Appwrite with an API key. |

## MVP scope

**In**
- Owner signup (Appwrite Auth), business profile: name, slug, timezone, currency, logo
- Services: duration, buffers, price, deposit (none / fixed / %), "allow recurring"
- Staff: weekly availability, date exceptions, which services they do
- Public booking page `/{slug}`: service → staff → date/slot → (optional) repeat every N weeks → details → deposit → confirmation
- Stripe Connect onboarding; Checkout for the deposit
- Manage link (no customer accounts): cancel / reschedule a single booking or the whole series
- Cancellation policy: deposit refunded if cancelled ≥ `cancelPolicyHours` before, otherwise forfeited
- Emails: confirmation, 24h reminder, cancellation, owner notification
- Google Calendar per staff member: free/busy for availability, write confirmed bookings as events
- Owner dashboard: upcoming bookings, mark completed / no-show, refund deposit, cancel

**Out (later)**
SMS, intake forms, "anyone available", collecting the balance online, packages,
coupons, multi-location, embed widget, true calendar-monthly recurrence.

## Core flows

### One-off booking
1. Customer picks a slot. The server **re-computes availability** (never trusts the client).
2. Create a `bookings` row with `status=pending`, `holdExpiresAt=now+15m`.
3. In one Appwrite transaction, write `slot_locks` rows (deterministic IDs, see
   `src/lib/scheduling/locks.ts`). If any conflicts (409), roll back and return
   "slot just taken".
4. If deposit > 0: create a Stripe Checkout Session on the connected account
   (`payment_intent_data.application_fee_amount`, `metadata.bookingId`), redirect.
   If deposit = 0: confirm immediately.
5. Webhook `checkout.session.completed` → `status=confirmed`, `depositStatus=paid`,
   create the Google event, send emails. Must be idempotent.
6. A cron job expires stale `pending` rows and deletes their locks.

### Recurring booking
- Only for services with `allowRecurring`. Customer picks "every 1/2/3/4 weeks".
- Create a `booking_series` row and materialize occurrences for a **12-week
  rolling horizon** (`expandSeries`). A daily cron extends the horizon.
- **The first occurrence must be free.** Later occurrences that conflict are
  shown to the customer before paying, skipped, and the owner is notified.
- **Deposit:** charged on the first occurrence only. Repeat customers are
  low no-show risk; per-occurrence deposits can come later (that would need
  saved cards, which we're deferring).
- Cancel options from the manage link: this occurrence / this and future.
- Occurrences are anchored to local wall time (09:00 stays 09:00 across DST).

### Availability computation (`src/lib/scheduling/slots.ts`)
```
slots = weekly rules (business tz)
      − date exceptions
      − busy: confirmed/pending bookings (with buffers) + Google free/busy
      − min notice, beyond max advance
```
Pure, fully unit-tested, injected `now`. DST cases are covered by tests.

**Grid constraint:** durations, buffers and slot starts are multiples of
15 minutes. This keeps locking exact (adjacent bookings never share a lock
block) and keeps the UI simple.

## Data model (Appwrite TablesDB)
See `scripts/setup-appwrite.mjs` for the source of truth.

- `businesses`: owner, slug (unique), tz, currency, Stripe account, policies, plan
- `services`: timing, price, deposit config, allowRecurring
- `staff`: optional link to an Appwrite user, serviceIds[]
- `availability_rules` and `availability_exceptions`
- `booking_series`: recurrence rule, customer, materializedThrough
- `bookings`: one row per appointment (series occurrences included), status, deposit status, Stripe IDs, gcal event ID
- `slot_locks`: deterministic-ID rows for double-booking protection
- `calendar_connections`: encrypted Google refresh token per staff member

All tables are server-only (no client permissions). Ownership checks happen
in server actions, which avoids getting Appwrite permission rules wrong while
the model is changing.

## Mock mode (until Appwrite is ready)

`DATA_SOURCE=mock` (the default while no `APPWRITE_API_KEY` is set) runs the
whole app on an in-memory store seeded with two demo businesses. Payments,
Google Calendar and email are mock providers behind the interfaces in
`src/lib/booking/providers.ts`. Going live means writing `AppwriteRepo`
(implements `src/lib/data/repo.ts`), `StripePayments`, `GoogleCalendar` and an
email notifier, then wiring them in `src/lib/data/index.ts`. No page changes.

## Integrations: gotchas to plan for

- **Google OAuth verification.** Calendar event scopes are "sensitive";
  unverified apps are capped at 100 users and show a warning screen. Apply for
  verification as soon as the OAuth flow works. Plan for 2–6 weeks.
  Scopes: `calendar.freebusy` + `calendar.events.owned` (minimum needed).
- **Stripe Connect.** Use Express accounts with `charges_enabled` checked before
  allowing paid deposits. Listen to `account.updated`. Refunds go through the
  connected account (`refund_application_fee: true`).
- **Webhooks are at-least-once.** Key every handler on the Stripe event ID or
  the booking ID, and make state transitions conditional
  (`pending → confirmed` only).
- **Cron on Appwrite Cloud:** Appwrite Functions with a schedule call our
  `/api/cron/*` routes with `CRON_SECRET`. The same setup works self-hosted.

## Pricing (to validate)

| Plan | Price | Includes |
|---|---|---|
| Free | $0 | 1 staff, unlimited bookings, 2% fee on deposits |
| Solo | $12/mo | 0% fee, branding, reminders |
| Team | $29/mo | up to 10 staff, everything in Solo |

## Build order

1. ✅ Project scaffold, slot engine, recurrence, locks, validation (+ tests), Appwrite schema script
2. ✅ (mock data) Dashboard: bookings, services, staff, weekly hours, days off, settings. **Auth still mocked.**
3. ✅ (mock data) Public booking page, slot picker, holds + locks, deposit flow via mock checkout
4. Stripe Connect onboarding, real Checkout, webhook, refunds (mock provider in place)
5. ✅ (mock data) Recurring series: booking UI, conflict preview, horizon cron, cancel "this and following"
6. Emails via Appwrite Messaging (mock outbox in place); 24h reminder cron; manage link ✅; online reschedule
7. Google Calendar: OAuth, free/busy, write events; **submit for verification**
8. Dashboard polish, landing page, beta with 5–10 real businesses (start with one niche)

## Migrating to self-hosted Appwrite (later)
1. Stand up Appwrite ≥ 1.8 (Docker) and point `APPWRITE_ENDPOINT` at it.
2. `npm run setup:appwrite` to create the schema.
3. Migrate data with Appwrite's built-in Cloud → self-hosted migration tool.
4. Recreate scheduled Functions and the Messaging provider; rotate API keys.
