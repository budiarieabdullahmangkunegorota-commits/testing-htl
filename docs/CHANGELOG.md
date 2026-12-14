# Changelog

## Sprint 1 — Core Foundation, RBAC & Owner Settings (2026-12-14)
### Added
- **Prisma PostgreSQL Schema (`/prisma/schema.prisma`)**: Initialized exact schema covering Auth/RBAC/AuditLogs, Inventory/Housekeeping, Pricing/PeakOverrides/Addons, Guest CRM/Reservations/NightlyLocks, and Folio/Payments/Shifts.
- **Database Seed (`/prisma/seed.ts`)**: Added idempotent seeding and Supabase Auth synchronization for:
  - 3 Staff Users (`owner@hotel.local` as `OWNER`, `desk1@hotel.local` as `FRONT_DESK`, `hk1@hotel.local` as `HOUSEKEEPING`) synced into both Supabase Auth (`email_confirm: true`) and the PostgreSQL `User` table using `SEED_DEFAULT_PASSWORD`.
  - 3 Room Types & 50 Rooms: Superior (`101–120`), Superior Plus (`121–130`), Standard (`201–220`).
  - Default `HotelSettings`, 6 `RateRule` entries (`ROOM_ONLY` & `WITH_BREAKFAST` across Weekday/Weekend), and 3 `AddonCatalog` items (`EXTRA_BED`, `EARLY_CHECKIN`, `LATE_CHECKOUT`).
  - Automated Row-Level Security (`ENABLE ROW LEVEL SECURITY`) verification across all 14 PostgreSQL tables and `npm run db:setup` CLI shortcut.
- **Supabase Integration (`/src/lib/supabase.ts`, `/supabase/migrations/0001_sprint1_pms.sql`, `/src/modules/data-store/pms-repository.ts`)**:
  - Server-side Supabase Auth (`signInWithPassword`, `getUser`, `auth.admin.createUser`, and `SUPABASE_JWKS_URL` asymmetric JWT verification) supporting both `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` and legacy `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`.
  - Prisma (`DATABASE_URL`) / Supabase PostgREST repository with RLS-enabled SQL migration, plus first-run `claim-owner` bootstrapper and scrypt-hashed staff login when running in preview before external secrets are attached.
- **Modular Monolith Structure**:
  - `/src/shared`: `date-wib.ts` (Asia/Jakarta `YYYY-MM-DD` helpers), `money-idr.ts` (`BigInt` IDR formatting & bps fee math), `types.ts`.
  - `/src/modules/auth-rbac`: Role definitions, RBAC permission matrix, and Express `requireAuth` / `requireRole` middleware.
  - `/src/modules/inventory`, `/src/modules/pricing`, `/src/modules/reports`: Active Sprint 1 services with append-only `AuditLog` recording.
  - `/src/modules/crm-whatsapp`, `/src/modules/reservations`, `/src/modules/billing-ledger`, `/src/modules/ota-adapter`: Typed module boundaries and Phase 2 stub interfaces.
- **Owner Settings UI (OWNER-only)**:
  - Rooms & Room Types management (add, rename, reassign type, deactivate/reactivate).
  - Rate Rules matrix (Weekday vs Weekend + Room Only vs With Breakfast).
  - Peak Season WIB Date Overrides & Fixed Add-on Prices.
  - Hotel Settings (`weekendIncludesFriday`, `defaultHoldHours`, `defaultOtaBankFeeBps`, `maxDeskDiscountPercent`, `bankTransferInfo`), Staff Access & RBAC provisioning, and Audit Log trail.
- **Documentation**: Created `/docs/PRD.md`, `/docs/ARCHITECTURE.md`, and `/docs/CHANGELOG.md`.
