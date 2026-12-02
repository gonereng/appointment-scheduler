# Appointment Scheduler

Booking pages for service businesses: service selection, staff, deposits
(Stripe Connect), recurring appointments and Google Calendar sync.

See **[PLAN.md](./PLAN.md)** for product decisions, flows and build order.

## Stack
Next.js (App Router) · Appwrite (Cloud now, self-hosted later) · Stripe Connect · Google Calendar API

## Getting started

```bash
npm install
cp .env.example .env.local     # fill in Appwrite / Stripe / Google values
npm run setup:appwrite         # creates database, tables, indexes (idempotent)
npm run dev
```

## Scripts
| Script | What it does |
|---|---|
| `npm run dev` | Start Next.js locally |
| `npm test` | Unit tests (slot engine, recurrence, locks, validation) |
| `npm run lint` | ESLint |
| `npm run setup:appwrite` | Create or update the Appwrite schema from `scripts/setup-appwrite.mjs` |

## Layout
```
src/lib/scheduling/   pure scheduling logic: slots, recurrence, locks (tested)
src/lib/validation.ts zod schemas, deposit calculation
src/lib/appwrite/     all Appwrite access goes through here
scripts/              Appwrite schema setup
```
