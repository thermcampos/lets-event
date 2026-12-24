# AGENTS.md - Let's Event Developer Guide

This guide documents essential context for AI agents working on the Let's Event codebase.

## Project Overview

Let's Event is a Calendly-like scheduling application built with Next.js 16, featuring:
- User authentication via NextAuth v5 (credentials + Google OAuth)
- Availability management per user
- Event type creation with booking constraints
- Public booking pages
- Google Calendar integration with auto event creation
- Email notifications via Resend

## Tech Stack

| Category | Technology |
|----------|------------|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 5 |
| Database | PostgreSQL (16 locally) + Prisma ORM 8 |
| Auth | NextAuth v5 (Credentials + Google OAuth) |
| UI | Tailwind CSS 4 + shadcn/ui |
| Testing | Playwright (E2E) + Vitest (Unit) |
| Linting | Biome 2.4.4 |
| Email | Resend |

## Essential Commands

```bash
# Development
npm run dev              # Start dev server (Turbopack)

# Build & Deploy
npm run build            # Production build
npm run vercel-build     # Apply migrations + build

# Database
npm run contract:emit    # Regenerate src/prisma after editing the schema
npm run migration:plan   # Plan a migration (-- --name <description>)
npm run db:migrate       # Apply migrations
npm run db:update        # Push the contract without a migration (throwaway DBs only)
npm run db:studio        # Open Prisma Studio
npm run db:seed          # Seed database

# Code Quality
npm run lint             # Check with Biome
npm run format           # Format with Biome

# Testing
task test:integration    # Integration tests against the compose Postgres
task test:e2e            # E2E tests on Chromium in the Playwright Docker image (args after --)
task test:e2e:all        # E2E tests on every browser
npm run test:ui          # Playwright UI mode
npm run test:headed      # Playwright headed mode
npm run test:debug       # Playwright debug mode
npm run test:codegen     # Playwright codegen for tests

# Docker
docker-compose up -d     # Start PostgreSQL locally
```

## Code Organization

```
src/                     # All application code (@/* alias -> src/*)
  auth.ts, auth.config.ts, proxy.ts
  app/
    ├── api/               # API routes (NextAuth, slots, bookings)
    ├── dashboard/         # Protected dashboard pages
    │   ├── availability/  # Weekly availability management
    │   ├── event-types/   # CRUD for event types
    │   ├── bookings/      # Manage existing bookings
    │   ├── settings/      # User settings, Google Calendar connect
    │   └── integrations/    # Integration management
    ├── book/[username]/   # Public booking pages
    ├── booking/           # Booking flow (cancel, reschedule, success)
    ├── login/             # Auth pages
    └── register/

  components/
    ├── ui/                # shadcn/ui components (Button, Card, etc.)
    └── *.tsx              # App components (booking-form, etc.)

  lib/
    ├── prisma.server.ts   # Prisma client on a pg Pool (DO NOT import in middleware/client)
    ├── auth-adapter.ts    # Auth.js adapter, built on the data layer
    ├── actions/           # Server action bodies (importable, unit-tested); pages hold thin "use server" wrappers
    ├── data/              # Every database query; the only code that uses the ORM
    ├── slots.ts           # Slot calculation logic
    ├── google-calendar.ts # Google Calendar API integration
    ├── resend.ts          # Email sending
    └── utils.ts           # cn() helper for Tailwind

  prisma/                # Generated contract.json + contract.d.ts (never hand-edit)

prisma/
  └── schema.prisma      # Database schema, the source of the contract

migrations/            # Prisma 8 migrations and the `db` ref

tests/
  ├── e2e/               # Playwright E2E tests
  ├── integration/       # Vitest tests against a real Postgres
  └── unit/              # Vitest unit tests
```

## Critical Patterns & Gotchas

### Prisma Client Usage

Queries live in `src/lib/data/*`. Pages, routes and actions call those functions and never import `prisma`; row types come from `@/lib/data/types`. Updates and deletes reject when no row matches.

Inside `src/lib/data`, use the server client:

```typescript
// src/lib/data/*
import { db } from "@/lib/prisma.server";

const users = db.orm.public.User;
users.first({ id }); // null when nothing matches

// Do NOT import db in:
// - proxy.ts (use auth from @/auth instead)
// - Client components
// - Edge runtime
```

`lib/prisma.server.ts` uses a `pg` Pool, which requires the Node.js runtime.

Prisma 8 traps (handled in `src/lib/data`; keep it that way):
- `updateFirst` and `deleteFirst` resolve to `null` when nothing matches: wrap them in `found()`.
- An `undefined` value in a filter object throws.
- Included parent relations are typed as nullable: narrow them with `withParent()`.

API reference: `node_modules/@prisma/orm-postgres/skills/prisma-8/references/`.

### Schema changes and migrations

1. Edit `prisma/schema.prisma`
2. `npm run contract:emit`
3. `npm run migration:plan -- --name <description>`
4. `npm run db:migrate` (also moves `migrations/app/refs/db.json` forward)
5. Commit the schema, `src/prisma` and `migrations`. Never hand-edit the last two.

A database created by Prisma 7 must be adopted once before it can be migrated:
`npx prisma db sign --no-advance-ref` (with `DATABASE_URL` pointing at it).

### Google Calendar Integration

Google OAuth requires special scope for Calendar access:
```typescript
// auth.ts - Note the extended scope
authorization: {
  params: {
    scope: "openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    prompt: "consent",
  },
}
```

When Google Calendar is connected, bookings automatically create calendar events with Google Meet links.

### Available Slots Algorithm

Slot calculation happens in `lib/slots.ts`:
- Takes user availability (day of week + time ranges)
- Filters out existing bookings
- Respects constraints (min notice, max notice, max bookings/week)
- Returns available TimeSlot objects

### Booking Constraints System

Each EventType has configurable constraints:
- `minimumNoticeHours`: Hours before booking that can be made (default: 24)
- `maximumNoticeDays`: Days in advance booking can be made (default: 14)
- `maxBookingsPerWeek`: Maximum bookings per week for this event type (null = unlimited)

### Username-Based Public URLs

Public booking uses `username` + `slug` pattern:
- `/book/:username` - Lists user's event types
- `/book/:username/:slug` - Specific event type booking page

Username must be unique (see User model in schema.prisma).

### Slot Availability API

GET `/api/slots?eventTypeId=X&date=YYYY-MM-DD` returns available slots for a date.

### Testing Patterns

**E2E Tests (Playwright):**
- Tests in `tests/e2e/` directory
- Use `generateTestUser()` for unique test data to avoid conflicts
- Run via `task test:e2e`: a `letsevent-e2e` compose service (profile `e2e`) runs the official Playwright image against `letsevent-db`, so nothing is installed on the host
- The image tag in `docker-compose.yml` must match `@playwright/test` in `package.json` (pinned exactly); bump both together
- Tests run against a real database (the compose Postgres; migrations are applied before the run)
- Tests cover end-to-end flows: auth, availability, event types, booking, constraints

**Integration Tests (Vitest, `vitest.integration.config.ts`):**
- Tests in `tests/integration/`, run via `task test:integration` (uses a separate `eventme_test` database)
- Fixtures and assertions use plain SQL (`tests/integration/db.ts`) so they survive an ORM change
- They cover `src/lib/data/**` (100% enforced); every data function needs a test here

**Unit Tests (Vitest):**
- Tests in `tests/unit/` directory
- Uses `happy-dom` environment
- Mock the data layer (`tests/unit/helpers/data-mock.ts`), not Prisma
- Setup in `vitest.setup.ts` imports jest-dom matchers

### Booking Status Flow

```
confirmed -> cancelled (via cancel API)
confirmed -> rescheduled (new booking created, old cancelled)
```

Cancelled bookings are excluded from slot availability calculations.

### Guest Cancel/Reschedule Links

Links carry an HMAC-signed `?token=` (`lib/booking-token.ts`, keyed by `AUTH_SECRET`, expires at the booking's end time). Both POST routes require a valid token or the signed-in host who owns the booking (`lib/booking-access.ts`). Always build links with `getBookingLinks(id, expiresAt)`.

### Middleware Auth Flow

```typescript
// middleware.ts
- Dashboard routes: redirect to /login if not authenticated
- Auth routes (/login, /register): redirect to /dashboard if authenticated
- Uses NextAuth v5 with JWT strategy
```

### Date Handling

- All dates stored in UTC in database
- User timezone stored in `User.timezone` (default: "UTC")
- Slot calculations use date-fns with user's timezone
- API accepts dates as ISO strings

## Environment Variables

Required for development:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:55002/eventme"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="generate with: openssl rand -base64 32"
AUTH_URL="http://localhost:3000"
AUTH_SECRET="generate with: openssl rand -base64 32"

# Optional: Google OAuth (for Calendar integration)
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""

# Optional: Resend (for email notifications)
RESEND_API_KEY=""
```

## Code Style

- **Formatter**: Biome 2.4.4 (exact devDependency; CI and local use the same binary, see #74)
- **Indent**: 2 spaces
- **Quotes**: Double quotes
- **Semicolons**: Required

## Database Schema Highlights

**Key Relationships:**
- User has many Availability, EventType, Booking
- EventType has many Booking
- Booking belongs to User and EventType

**Important Fields:**
- `User.username`: Unique, used for public URLs
- `User.timezone`: For slot calculations
- `EventType.slug`: Unique identifier for public booking
- `Booking.status`: "confirmed" | "cancelled" | "completed"
- `Booking.googleCalendarEventId`: Links to Google Calendar event

## CI/CD Pipeline

GitHub Actions (`.github/workflows/ci.yml`, pull requests to `main`):
1. **Build job**: contract and migration checks, typecheck, lint, unit tests with coverage, build
2. **Integration job**: apply migrations to a Postgres service, `db verify`, run `npm run test:integration`
3. **E2E job**: apply migrations to a Postgres service, run Playwright on Chromium

Node is pinned to 24.x (`package.json` `engines`, `.node-version`).

## Common Tasks

**Add a new API route:**
1. Create file in `src/app/api/[name]/route.ts`
2. Export `GET|POST|PATCH|DELETE` handler functions
3. Query through `src/lib/data/*` for database access

**Add a new dashboard page:**
1. Create directory in `src/app/dashboard/[page]/`
2. Add `page.tsx` (server component by default)
3. Add auth check at top: `await auth()` from `@/auth`

**Add a shadcn/ui component:**
```bash
npx shadcn add [component-name]
```

**Change the database schema:** see "Schema changes and migrations" above.

## Resources

- NextAuth v5 docs: https://authjs.dev/
- Prisma docs: https://www.prisma.io/docs
- shadcn/ui: https://ui.shadcn.com/
- Playwright: https://playwright.dev/

## Agent skills

### Issue tracker

Issues are tracked as GitHub issues in this repo (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
