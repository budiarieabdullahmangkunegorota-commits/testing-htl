-- Sprint 1 Supabase PostgreSQL Schema (aligned with /prisma/schema.prisma)
-- Safe to run in Supabase SQL Editor or via `npx prisma db push`.

DO $$ BEGIN
  CREATE TYPE "Role" AS ENUM ('OWNER', 'FRONT_DESK', 'HOUSEKEEPING');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "HkStatus" AS ENUM ('READY', 'CLEAN_UP', 'DIRTY', 'OUT_OF_ORDER');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "MealPlan" AS ENUM ('ROOM_ONLY', 'WITH_BREAKFAST');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "BookingSource" AS ENUM ('WALK_IN', 'WHATSAPP', 'PHONE', 'CORPORATE', 'AGODA', 'TRAVELOKA', 'BOOKING_COM', 'OTHER_OTA');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "BookingStatus" AS ENUM ('NEW_PENDING_DP', 'CONFIRMED', 'ARRIVED', 'CHECKED_OUT', 'CANCELLED', 'VOIDED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIAL_DP', 'PAID_IN_FULL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "FolioItemType" AS ENUM ('ROOM_NIGHT', 'EXTRA_BED', 'EARLY_CHECKIN', 'LATE_CHECKOUT', 'DISCOUNT');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'QRIS', 'BANK_TRANSFER', 'EDC_CARD', 'OTA_PAYOUT');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "fullName" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL REFERENCES "User"("id"),
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "beforeJson" JSONB,
  "afterJson" JSONB,
  "reason" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "AuditLog_entityType_entityId_idx" ON "AuditLog" ("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog" ("createdAt");

CREATE TABLE IF NOT EXISTS "RoomType" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS "Room" (
  "id" TEXT PRIMARY KEY,
  "roomNumber" TEXT NOT NULL UNIQUE,
  "roomTypeId" TEXT NOT NULL REFERENCES "RoomType"("id"),
  "hkStatus" "HkStatus" NOT NULL DEFAULT 'READY',
  "hkNote" TEXT,
  "hkUpdatedAt" TIMESTAMPTZ,
  "hkUpdatedById" TEXT REFERENCES "User"("id"),
  "isActive" BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS "Room_roomTypeId_idx" ON "Room" ("roomTypeId");

CREATE TABLE IF NOT EXISTS "HotelSettings" (
  "id" TEXT PRIMARY KEY DEFAULT 'default',
  "hotelName" TEXT NOT NULL DEFAULT 'Pangandaran Hotel',
  "weekendIncludesFriday" BOOLEAN NOT NULL DEFAULT false,
  "defaultHoldHours" INTEGER NOT NULL DEFAULT 3,
  "defaultOtaBankFeeBps" INTEGER NOT NULL DEFAULT 250,
  "maxDeskDiscountPercent" INTEGER,
  "bankTransferInfo" TEXT NOT NULL DEFAULT 'BCA 1234567890 a/n Hotel'
);

CREATE TABLE IF NOT EXISTS "RateRule" (
  "id" TEXT PRIMARY KEY,
  "roomTypeId" TEXT NOT NULL REFERENCES "RoomType"("id"),
  "mealPlan" "MealPlan" NOT NULL,
  "weekdayRate" BIGINT NOT NULL,
  "weekendRate" BIGINT NOT NULL,
  UNIQUE ("roomTypeId", "mealPlan")
);

CREATE TABLE IF NOT EXISTS "PeakOverride" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "roomTypeId" TEXT NOT NULL REFERENCES "RoomType"("id"),
  "mealPlan" "MealPlan" NOT NULL,
  "startDate" DATE NOT NULL,
  "endDate" DATE NOT NULL,
  "nightlyRate" BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS "PeakOverride_roomTypeId_startDate_endDate_idx"
  ON "PeakOverride" ("roomTypeId", "startDate", "endDate");

CREATE TABLE IF NOT EXISTS "AddonCatalog" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "defaultPrice" BIGINT NOT NULL,
  "isPerNight" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true
);

-- Enable Row-Level Security on all tables so direct anon PostgREST access stays locked down
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RoomType" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Room" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HotelSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RateRule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PeakOverride" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AddonCatalog" ENABLE ROW LEVEL SECURITY;
