# Architecture — Modular Monolith (50-Room Hotel PMS)

## 1. System Topology
The codebase follows a **Modular Monolith** structure inside a single deployable repository, enforcing strict domain boundaries between modules while sharing core money (`BigInt` IDR) and calendar (`Asia/Jakarta` WIB `YYYY-MM-DD`) utilities.

```text
/docs
  PRD.md                    # Product requirements & roadmap
  ARCHITECTURE.md           # System boundaries, data rules & Sprint setup
  CHANGELOG.md              # Sprint-by-sprint release history
/prisma
  schema.prisma             # Canonical PostgreSQL schema (User, AuditLog, RoomType, Room, HotelSettings, RateRule, PeakOverride, AddonCatalog, Guest, Booking, BookingNightlyLock, FolioItem, Shift, Payment)
  seed.ts                   # Idempotent seed for 3 users, 3 room types, 50 rooms, HotelSettings, RateRules, AddonCatalog
/supabase
  /migrations
    0001_sprint1_pms.sql    # Idempotent SQL schema + Row-Level Security baseline for Supabase
/src
  /shared
    date-wib.ts             # Pure WIB (Asia/Jakarta) YYYY-MM-DD calendar math
    money-idr.ts            # BigInt IDR parsers, formatters & bps fee calculators
    types.ts                # Cross-module DTOs & enums
  /modules
    /auth-rbac              # Role definitions, Express RBAC middleware (Supabase JWT + HMAC session), staff client
    /data-store             # Unified Prisma (DATABASE_URL) / Supabase PostgREST / preview repository
    /inventory              # RoomType & Room management + canonical 50-room seed defaults
    /pricing                # RateRules, PeakOverrides, AddonCatalog, HotelSettings
    /crm-whatsapp           # Guest CRM & +628 WhatsApp normalization (Phase 2 ready)
    /reservations           # Booking & BookingNightlyLock contracts (Phase 2 ready)
    /billing-ledger         # Folio, split payment & Shift handover contracts (Phase 2 ready)
    /reports                # AuditLog & occupancy/revenue interfaces
    /ota-adapter            # Phase 2 OTA channel adapter stub interface
  /lib
    supabase.ts             # Server-side Supabase Auth & Service Role clients
    api-client.ts           # Browser API client with in-memory Bearer token
  /components               # React UI views (Login, Owner Settings, Role-gated Front Desk & HK previews)
server.ts                   # Express API server + Vite SSR/dev middleware on port 3000
```

## 2. Core Engineering Invariants
1. **Anti-Tamper & Audit Trail**:
   - No `DELETE` endpoints or hard-delete mutations exist for bookings, payments, shifts, rooms, or audit logs.
   - Inventory and pricing items are deactivated via `isActive: false`.
   - Every configuration change, deactivation, or staff role change records an immutable `AuditLog` record (`actorId`, `action`, `entityType`, `entityId`, `beforeJson`, `afterJson`, `createdAt`).
2. **Money & Date Integrity**:
   - Rupiah values are parsed and computed with `BigInt` (`src/shared/money-idr.ts`) with zero floating-point arithmetic.
   - Basis-point fees (`defaultOtaBankFeeBps`, e.g. `250` = `2.50%`, `300` = `3.00%`) use integer division `(gross * BigInt(bps) + 5000n) / 10000n`.
   - Dates are represented as pure `YYYY-MM-DD` strings evaluated in `Asia/Jakarta` (`UTC+7`) via `src/shared/date-wib.ts`.
3. **RBAC Security**:
   - Express routes under `/api/owner/*` enforce `requireAuth` and `requireRole('OWNER')` (`src/modules/auth-rbac/middleware.ts`).
   - Session tokens are held strictly in browser memory and never stored in `localStorage` or `sessionStorage`.

## 3. Sprint 1 Setup Steps (Supabase + Prisma)
1. In AI Studio **Secrets** (or `.env`), configure:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY` (or legacy `SUPABASE_ANON_KEY`)
   - `SUPABASE_SECRET_KEY` (unmasked; or legacy `SUPABASE_SERVICE_ROLE_KEY`)
   - `SUPABASE_JWKS_URL` (optional; defaults to `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`)
   - `DATABASE_URL` (Supabase **Session Pooler** or **Direct** PostgreSQL URI on port `5432`, required for schema push)
   - `SEED_DEFAULT_PASSWORD` (minimum 8 characters; required when seeding & syncing staff accounts to Supabase Auth)
2. Generate the Prisma client, push the schema, and run the unified seed + Supabase Auth sync:
   - Run `npm run db:generate && npm run db:push && npm run db:seed` (or `npm run db:setup`)
   - `db:seed` idempotently provisions `owner@hotel.local`, `desk1@hotel.local`, and `hk1@hotel.local` in both **Supabase Auth** and the `User` table, seeds 3 room types, 50 rooms, `HotelSettings`, 6 `RateRule` rows, and 3 `AddonCatalog` rows, and enables **Row-Level Security** on all 14 PostgreSQL tables.
3. Start the full-stack app:
   - `npm run dev` (`tsx server.ts` on port `3000`).
