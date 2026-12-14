import crypto from 'node:crypto';
import 'dotenv/config';
import { MealPlan, PrismaClient, Role } from '@prisma/client';
import {
  getSupabaseAdminClient,
  getSupabaseConfigStatus,
  getSupabaseSecretKey,
  getSupabaseUrl,
} from '../src/lib/supabase.ts';

const prisma = new PrismaClient();

function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

const ALL_SCHEMA_TABLES = [
  'User',
  'AuditLog',
  'RoomType',
  'Room',
  'HotelSettings',
  'RateRule',
  'PeakOverride',
  'AddonCatalog',
  'Guest',
  'Booking',
  'BookingNightlyLock',
  'FolioItem',
  'Shift',
  'Payment',
] as const;

function validateEnvironment(): { effectivePassword: string; syncAuth: boolean } {
  const dbUrl = process.env['DATABASE_URL']?.trim() || '';
  if (!dbUrl || dbUrl.includes('•')) {
    throw new Error(
      'Missing or masked DATABASE_URL. Add your Supabase PostgreSQL Session Pooler or Direct connection URI (port 5432) to AI Studio Secrets.',
    );
  }

  const rawSecretKey =
    process.env['SUPABASE_SECRET_KEY']?.trim() ||
    process.env['SUPABASE_SERVICE_ROLE_KEY']?.trim() ||
    '';
  if (rawSecretKey.includes('•')) {
    throw new Error(
      'SUPABASE_SECRET_KEY appears masked (contains "••••"). Copy the full unmasked secret key from Supabase Dashboard -> Project Settings -> API Keys.',
    );
  }

  const cfg = getSupabaseConfigStatus();
  const hasUrl = Boolean(getSupabaseUrl());
  const hasSecret = Boolean(getSupabaseSecretKey());
  const syncAuth = cfg.hasAdminConfig;

  if (hasUrl && !hasSecret) {
    console.warn(
      'Warning: SUPABASE_URL is set without an unmasked SUPABASE_SECRET_KEY. Supabase Auth user sync will be skipped.',
    );
  }

  const seedPassword = process.env['SEED_DEFAULT_PASSWORD']?.trim() || '';
  if (syncAuth || process.env['NODE_ENV'] === 'production') {
    if (!seedPassword || seedPassword.length < 8) {
      throw new Error(
        'SEED_DEFAULT_PASSWORD (minimum 8 characters) is required when syncing accounts to Supabase Auth or running in production.',
      );
    }
    return { effectivePassword: seedPassword, syncAuth };
  }

  if (seedPassword && seedPassword.length < 8) {
    throw new Error('SEED_DEFAULT_PASSWORD must be at least 8 characters.');
  }

  return {
    effectivePassword: seedPassword || 'Pangandaran2026!',
    syncAuth: false,
  };
}

async function syncUsersToSupabaseAuth(
  users: Array<{ email: string; fullName: string; role: Role }>,
  password: string,
): Promise<void> {
  const sbAdmin = getSupabaseAdminClient();
  if (!sbAdmin) return;

  const existingByEmail = new Map<string, string>();
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await sbAdmin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list Supabase Auth users: ${error.message}`);
    }
    for (const u of data.users) {
      if (u.email) {
        existingByEmail.set(u.email.toLowerCase(), u.id);
      }
    }
    if (data.users.length < perPage) break;
    page += 1;
  }

  for (const user of users) {
    const email = user.email.toLowerCase();
    const existingId = existingByEmail.get(email);

    if (existingId) {
      const { error } = await sbAdmin.auth.admin.updateUserById(existingId, {
        password,
        email_confirm: true,
        user_metadata: {
          fullName: user.fullName,
          role: user.role,
        },
      });
      if (error) {
        throw new Error(`Failed to update Supabase Auth user ${email}: ${error.message}`);
      }
      console.log(`Supabase Auth synced (updated): ${email} [${user.role}]`);
    } else {
      const { error } = await sbAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          fullName: user.fullName,
          role: user.role,
        },
      });
      if (error) {
        throw new Error(`Failed to create Supabase Auth user ${email}: ${error.message}`);
      }
      console.log(`Supabase Auth synced (created): ${email} [${user.role}]`);
    }
  }
}

async function ensureRowLevelSecurityEnabled(): Promise<void> {
  for (const tableName of ALL_SCHEMA_TABLES) {
    // Table names come strictly from ALL_SCHEMA_TABLES constant allowlist above.
    await prisma.$executeRawUnsafe(`ALTER TABLE "${tableName}" ENABLE ROW LEVEL SECURITY;`);
  }
  console.log(`Row-Level Security verified on ${ALL_SCHEMA_TABLES.length} PostgreSQL tables.`);
}

async function main() {
  const { effectivePassword, syncAuth } = validateEnvironment();

  // 1. Seed 3 Users: Owner, Front Desk, Housekeeping
  const usersToSeed = [
    {
      email: 'owner@hotel.local',
      fullName: 'Property Owner',
      role: Role.OWNER,
    },
    {
      email: 'desk1@hotel.local',
      fullName: 'Front Desk Staff 1',
      role: Role.FRONT_DESK,
    },
    {
      email: 'hk1@hotel.local',
      fullName: 'Housekeeping Lead 1',
      role: Role.HOUSEKEEPING,
    },
  ];

  if (syncAuth) {
    await syncUsersToSupabaseAuth(usersToSeed, effectivePassword);
  }

  const seededUsers: Record<string, string> = {};
  for (const user of usersToSeed) {
    const upserted = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        fullName: user.fullName,
        role: user.role,
        isActive: true,
        passwordHash: hashPassword(effectivePassword),
      },
      create: {
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        isActive: true,
        passwordHash: hashPassword(effectivePassword),
      },
    });
    seededUsers[user.email] = upserted.id;
  }

  // 2. Seed Default HotelSettings
  await prisma.hotelSettings.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      hotelName: 'Pangandaran Hotel',
      weekendIncludesFriday: false,
      defaultHoldHours: 3,
      defaultOtaBankFeeBps: 250,
      maxDeskDiscountPercent: null,
      bankTransferInfo: 'BCA 1234567890 a/n Pangandaran Hotel',
    },
  });

  // 3. Seed 3 Room Types: Superior (101-120), Superior Plus (121-130), Standard (201-220)
  const roomTypeDefs = [
    {
      code: 'SUP',
      name: 'Superior',
      description: 'First floor garden and pool wing rooms (101–120)',
      sortOrder: 1,
      weekdayRoomOnly: 650000n,
      weekendRoomOnly: 775000n,
      weekdayBreakfast: 775000n,
      weekendBreakfast: 900000n,
      roomNumbers: Array.from({ length: 20 }, (_, i) => String(101 + i)),
    },
    {
      code: 'SUP_PLUS',
      name: 'Superior Plus',
      description: 'Extended corner & coastal terrace rooms (121–130)',
      sortOrder: 2,
      weekdayRoomOnly: 850000n,
      weekendRoomOnly: 990000n,
      weekdayBreakfast: 990000n,
      weekendBreakfast: 1150000n,
      roomNumbers: Array.from({ length: 10 }, (_, i) => String(121 + i)),
    },
    {
      code: 'STD',
      name: 'Standard',
      description: 'Second floor courtyard rooms (201–220)',
      sortOrder: 3,
      weekdayRoomOnly: 450000n,
      weekendRoomOnly: 550000n,
      weekdayBreakfast: 550000n,
      weekendBreakfast: 650000n,
      roomNumbers: Array.from({ length: 20 }, (_, i) => String(201 + i)),
    },
  ];

  for (const rt of roomTypeDefs) {
    const roomType = await prisma.roomType.upsert({
      where: { code: rt.code },
      update: {
        name: rt.name,
        description: rt.description,
        sortOrder: rt.sortOrder,
        isActive: true,
      },
      create: {
        code: rt.code,
        name: rt.name,
        description: rt.description,
        sortOrder: rt.sortOrder,
        isActive: true,
      },
    });

    // Seed 50 rooms idempotently
    for (const roomNumber of rt.roomNumbers) {
      await prisma.room.upsert({
        where: { roomNumber },
        update: {
          roomTypeId: roomType.id,
        },
        create: {
          roomNumber,
          roomTypeId: roomType.id,
          isActive: true,
        },
      });
    }

    // Seed RateRule rows (ROOM_ONLY and WITH_BREAKFAST for Weekday/Weekend)
    await prisma.rateRule.upsert({
      where: {
        roomTypeId_mealPlan: {
          roomTypeId: roomType.id,
          mealPlan: MealPlan.ROOM_ONLY,
        },
      },
      update: {},
      create: {
        roomTypeId: roomType.id,
        mealPlan: MealPlan.ROOM_ONLY,
        weekdayRate: rt.weekdayRoomOnly,
        weekendRate: rt.weekendRoomOnly,
      },
    });

    await prisma.rateRule.upsert({
      where: {
        roomTypeId_mealPlan: {
          roomTypeId: roomType.id,
          mealPlan: MealPlan.WITH_BREAKFAST,
        },
      },
      update: {},
      create: {
        roomTypeId: roomType.id,
        mealPlan: MealPlan.WITH_BREAKFAST,
        weekdayRate: rt.weekdayBreakfast,
        weekendRate: rt.weekendBreakfast,
      },
    });
  }

  // 4. Seed AddonCatalog (EXTRA_BED, EARLY_CHECKIN, LATE_CHECKOUT)
  const addons = [
    {
      code: 'EXTRA_BED',
      name: 'Extra Bed',
      defaultPrice: 150000n,
      isPerNight: true,
    },
    {
      code: 'EARLY_CHECKIN',
      name: 'Early Check-In',
      defaultPrice: 100000n,
      isPerNight: false,
    },
    {
      code: 'LATE_CHECKOUT',
      name: 'Late Check-Out',
      defaultPrice: 100000n,
      isPerNight: false,
    },
  ];

  for (const addon of addons) {
    await prisma.addonCatalog.upsert({
      where: { code: addon.code },
      update: {},
      create: {
        code: addon.code,
        name: addon.name,
        defaultPrice: addon.defaultPrice,
        isPerNight: addon.isPerNight,
        isActive: true,
      },
    });
  }

  // 5. Append initial Sprint 1 AuditLog if none exists for bootstrap
  const existingBootstrapLog = await prisma.auditLog.findFirst({
    where: {
      action: 'SPRINT_1_SEED_INITIALIZED',
      entityType: 'HotelSettings',
      entityId: 'default',
    },
  });

  if (!existingBootstrapLog && seededUsers['owner@hotel.local']) {
    await prisma.auditLog.create({
      data: {
        actorId: seededUsers['owner@hotel.local'],
        action: 'SPRINT_1_SEED_INITIALIZED',
        entityType: 'HotelSettings',
        entityId: 'default',
        afterJson: {
          roomTypes: 3,
          rooms: 50,
          rateRules: 6,
          addons: 3,
          supabaseAuthSynced: syncAuth,
        },
        reason: 'Initial Sprint 1 property inventory, pricing, and staff Auth seed',
      },
    });
  }

  // 6. Enforce Row-Level Security on all PostgreSQL tables in public schema
  await ensureRowLevelSecurityEnabled();

  console.log(
    `Seed completed: 3 users${syncAuth ? ' (synced to Supabase Auth)' : ''}, 3 room types, 50 rooms, HotelSettings, 6 RateRules, 3 AddonCatalog items.`,
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
