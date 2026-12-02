# Appointment Scheduler

Booking pages for service businesses: service selection, staff, deposits
(Stripe Connect), recurring appointments and Google Calendar sync.

See **[PLAN.md](./PLAN.md)** for product decisions, flows and build order.

## Stack
Next.js (App Router) · Appwrite (Cloud now, self-hosted later) · Stripe Connect · Google Calendar API

## Getting started

```bash
npm install
npm run dev
```

With no Appwrite keys set, the app runs in **demo mode** on in-memory data:

- http://localhost:3000/sparkle-cleaning — cleaning company (deposits, recurring)
- http://localhost:3000/bright-minds — tutor (no deposit)
- http://localhost:3000/dashboard — owner dashboard (auth is mocked)
- http://localhost:3000/dashboard/outbox — emails that would have been sent

Data resets when the server restarts. Payments use a test checkout page.

### Using Appwrite (once ready)
```bash
cp .env.example .env.local     # fill in Appwrite / Stripe / Google values
npm run setup:appwrite         # creates database, tables, indexes (idempotent)
```

## Scripts
| Script | What it does |
|---|---|
| `npm run dev` | Start Next.js locally |
| `npm test` | Unit tests (slot engine, recurrence, locks, validation, booking flows) |
| `npm run lint` | ESLint |
| `npm run setup:appwrite` | Create or update the Appwrite schema from `scripts/setup-appwrite.mjs` |

## Layout
```
src/lib/scheduling/   pure scheduling logic: slots, recurrence, locks (tested)
src/lib/validation.ts zod schemas, deposit calculation
src/lib/booking/      booking flows (holds, deposits, series, cancel) + provider interfaces
src/lib/data/         Repo interface, in-memory MockRepo + demo seed
src/lib/appwrite/     all Appwrite access goes through here
scripts/              Appwrite schema setup
```
