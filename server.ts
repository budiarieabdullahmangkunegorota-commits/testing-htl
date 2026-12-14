import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { getSupabaseAuthClient, getSupabaseConfigStatus } from './src/lib/supabase.ts';
import {
  issueSessionToken,
  requireAuth,
  requireRole,
  type AuthRequest,
} from './src/modules/auth-rbac/middleware.ts';
import {
  claimInitialOwnerPassword,
  createAddonRecord,
  createOrInviteStaffRecord,
  createPeakOverrideRecord,
  createRoomRecord,
  createRoomTypeRecord,
  findUserByEmailWithHash,
  getAuthBootstrapState,
  getPropertySnapshot,
  updateAddonRecord,
  updateHotelSettingsRecord,
  updatePeakOverrideRecord,
  updateRoomHkStatus,
  updateRoomRecord,
  updateRoomTypeRecord,
  updateStaffRoleRecord,
  upsertRateRuleRecord,
  verifyScryptPassword,
} from './src/modules/data-store/pms-repository.ts';
import { todayWib } from './src/shared/date-wib.ts';
import type { HkStatus, MealPlan, Role } from './src/shared/types.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      wibDate: todayWib(),
    });
  });

  app.get('/api/auth/status', async (_req, res) => {
    try {
      const state = await getAuthBootstrapState();
      res.json(state);
    } catch (err) {
      console.error('Auth status check failed:', err);
      res.status(500).json({ error: 'Unable to check authentication status.' });
    }
  });

  app.post('/api/auth/claim-owner', async (req, res) => {
    try {
      const { password } = req.body as { password?: unknown };
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const owner = await claimInitialOwnerPassword(password);
      const token = issueSessionToken({
        id: owner.id,
        email: owner.email,
        fullName: owner.fullName,
        role: owner.role,
      });
      res.json({ token, user: owner });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to initialize Owner password.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body as { email?: unknown; password?: unknown };
      if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const cfg = getSupabaseConfigStatus();

      if (cfg.hasAuthConfig) {
        const sb = getSupabaseAuthClient()!;
        const { data, error } = await sb.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (error || !data.session?.access_token) {
          res.status(401).json({ error: error?.message || 'Invalid email or password.' });
          return;
        }
        const staffRecord = await findUserByEmailWithHash(normalizedEmail);
        if (!staffRecord || !staffRecord.isActive) {
          res.status(403).json({ error: 'Account is inactive or not assigned a PMS role.' });
          return;
        }
        res.json({
          token: data.session.access_token,
          user: {
            id: staffRecord.id,
            email: staffRecord.email,
            fullName: staffRecord.fullName,
            role: staffRecord.role,
            isActive: staffRecord.isActive,
          },
        });
        return;
      }

      const user = await findUserByEmailWithHash(normalizedEmail);
      if (!user || !user.isActive || !user.passwordHash) {
        res.status(401).json({ error: 'Invalid credentials or account not initialized.' });
        return;
      }

      if (!verifyScryptPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = issueSessionToken({
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      });

      res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
          isActive: user.isActive,
        },
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Authentication failed.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.staff });
  });

  // Read snapshot (staff-wide inventory/rates; Owner-only staff & audit logs)
  app.get('/api/pms/snapshot', requireAuth, async (req: AuthRequest, res) => {
    try {
      const includeOwnerData = req.staff!.role === 'OWNER';
      const snapshot = await getPropertySnapshot(includeOwnerData);
      res.json(snapshot);
    } catch (err) {
      console.error('Failed to load PMS snapshot:', err);
      res.status(500).json({ error: 'Failed to load property data.' });
    }
  });

  // Housekeeping & Front Desk room status update
  app.patch(
    '/api/rooms/:id/hk',
    requireAuth,
    requireRole('OWNER', 'FRONT_DESK', 'HOUSEKEEPING'),
    async (req: AuthRequest, res) => {
      try {
        const roomId = String(req.params['id'] ?? '');
        const { hkStatus, hkNote } = req.body as { hkStatus?: unknown; hkNote?: unknown };
        const validStatuses: HkStatus[] = ['READY', 'CLEAN_UP', 'DIRTY', 'OUT_OF_ORDER'];
        if (typeof hkStatus !== 'string' || !validStatuses.includes(hkStatus as HkStatus)) {
          res.status(400).json({ error: 'Invalid housekeeping status.' });
          return;
        }
        await updateRoomHkStatus({
          roomId,
          hkStatus: hkStatus as HkStatus,
          hkNote: typeof hkNote === 'string' ? hkNote : null,
          actorId: req.staff!.id,
          actorEmail: req.staff!.email,
        });
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to update housekeeping status.',
        });
      }
    },
  );

  // ==========================================
  // OWNER-ONLY SETTINGS ROUTES
  // ==========================================

  app.post('/api/owner/room-types', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const { code, name, description, sortOrder } = req.body as {
        code?: unknown;
        name?: unknown;
        description?: unknown;
        sortOrder?: unknown;
      };
      if (typeof code !== 'string' || typeof name !== 'string' || !code.trim() || !name.trim()) {
        res.status(400).json({ error: 'Code and name are required.' });
        return;
      }
      await createRoomTypeRecord({
        code,
        name,
        description: typeof description === 'string' && description.trim() ? description.trim() : null,
        sortOrder: typeof sortOrder === 'number' ? sortOrder : 10,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create room type.' });
    }
  });

  app.patch('/api/owner/room-types/:id', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const id = String(req.params['id'] ?? '');
      const { name, description, sortOrder, isActive } = req.body as {
        name?: unknown;
        description?: unknown;
        sortOrder?: unknown;
        isActive?: unknown;
      };
      if (typeof name !== 'string' || !name.trim() || typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Valid name and isActive are required.' });
        return;
      }
      await updateRoomTypeRecord({
        id,
        name,
        description: typeof description === 'string' && description.trim() ? description.trim() : null,
        sortOrder: typeof sortOrder === 'number' ? sortOrder : 1,
        isActive,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update room type.' });
    }
  });

  app.post('/api/owner/rooms', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const { roomNumber, roomTypeId } = req.body as { roomNumber?: unknown; roomTypeId?: unknown };
      if (typeof roomNumber !== 'string' || typeof roomTypeId !== 'string' || !roomNumber.trim()) {
        res.status(400).json({ error: 'Room number and room type are required.' });
        return;
      }
      await createRoomRecord({
        roomNumber,
        roomTypeId,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create room.' });
    }
  });

  app.patch('/api/owner/rooms/:id', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const id = String(req.params['id'] ?? '');
      const { roomNumber, roomTypeId, isActive } = req.body as {
        roomNumber?: unknown;
        roomTypeId?: unknown;
        isActive?: unknown;
      };
      if (typeof roomNumber !== 'string' || typeof roomTypeId !== 'string' || typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Valid roomNumber, roomTypeId, and isActive are required.' });
        return;
      }
      await updateRoomRecord({
        id,
        roomNumber,
        roomTypeId,
        isActive,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update room.' });
    }
  });

  app.put('/api/owner/rate-rules', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const { roomTypeId, mealPlan, weekdayRate, weekendRate } = req.body as {
        roomTypeId?: unknown;
        mealPlan?: unknown;
        weekdayRate?: unknown;
        weekendRate?: unknown;
      };
      if (
        typeof roomTypeId !== 'string' ||
        (mealPlan !== 'ROOM_ONLY' && mealPlan !== 'WITH_BREAKFAST') ||
        (typeof weekdayRate !== 'string' && typeof weekdayRate !== 'number') ||
        (typeof weekendRate !== 'string' && typeof weekendRate !== 'number')
      ) {
        res.status(400).json({ error: 'Invalid rate rule payload.' });
        return;
      }
      await upsertRateRuleRecord({
        roomTypeId,
        mealPlan: mealPlan as MealPlan,
        weekdayRate,
        weekendRate,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save rate rule.' });
    }
  });

  app.post('/api/owner/peak-overrides', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const { name, roomTypeId, mealPlan, startDate, endDate, nightlyRate } = req.body as {
        name?: unknown;
        roomTypeId?: unknown;
        mealPlan?: unknown;
        startDate?: unknown;
        endDate?: unknown;
        nightlyRate?: unknown;
      };
      if (
        typeof name !== 'string' ||
        typeof roomTypeId !== 'string' ||
        (mealPlan !== 'ROOM_ONLY' && mealPlan !== 'WITH_BREAKFAST') ||
        typeof startDate !== 'string' ||
        typeof endDate !== 'string' ||
        (typeof nightlyRate !== 'string' && typeof nightlyRate !== 'number')
      ) {
        res.status(400).json({ error: 'Invalid peak override payload.' });
        return;
      }
      await createPeakOverrideRecord({
        name,
        roomTypeId,
        mealPlan: mealPlan as MealPlan,
        startDate,
        endDate,
        nightlyRate,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create peak override.' });
    }
  });

  app.patch('/api/owner/peak-overrides/:id', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const id = String(req.params['id'] ?? '');
      const { name, startDate, endDate, nightlyRate, isActive } = req.body as {
        name?: unknown;
        startDate?: unknown;
        endDate?: unknown;
        nightlyRate?: unknown;
        isActive?: unknown;
      };
      if (
        typeof name !== 'string' ||
        typeof startDate !== 'string' ||
        typeof endDate !== 'string' ||
        (typeof nightlyRate !== 'string' && typeof nightlyRate !== 'number') ||
        typeof isActive !== 'boolean'
      ) {
        res.status(400).json({ error: 'Invalid peak override update payload.' });
        return;
      }
      await updatePeakOverrideRecord({
        id,
        name,
        startDate,
        endDate,
        nightlyRate,
        isActive,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update peak override.' });
    }
  });

  app.post('/api/owner/addons', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const { code, name, defaultPrice, isPerNight } = req.body as {
        code?: unknown;
        name?: unknown;
        defaultPrice?: unknown;
        isPerNight?: unknown;
      };
      if (
        typeof code !== 'string' ||
        typeof name !== 'string' ||
        (typeof defaultPrice !== 'string' && typeof defaultPrice !== 'number') ||
        typeof isPerNight !== 'boolean'
      ) {
        res.status(400).json({ error: 'Invalid add-on payload.' });
        return;
      }
      await createAddonRecord({
        code,
        name,
        defaultPrice,
        isPerNight,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create add-on.' });
    }
  });

  app.patch('/api/owner/addons/:id', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const id = String(req.params['id'] ?? '');
      const { name, defaultPrice, isPerNight, isActive } = req.body as {
        name?: unknown;
        defaultPrice?: unknown;
        isPerNight?: unknown;
        isActive?: unknown;
      };
      if (
        typeof name !== 'string' ||
        (typeof defaultPrice !== 'string' && typeof defaultPrice !== 'number') ||
        typeof isPerNight !== 'boolean' ||
        typeof isActive !== 'boolean'
      ) {
        res.status(400).json({ error: 'Invalid add-on update payload.' });
        return;
      }
      await updateAddonRecord({
        id,
        name,
        defaultPrice,
        isPerNight,
        isActive,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update add-on.' });
    }
  });

  app.put('/api/owner/settings', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const {
        hotelName,
        weekendIncludesFriday,
        defaultHoldHours,
        defaultOtaBankFeeBps,
        maxDeskDiscountPercent,
        bankTransferInfo,
      } = req.body as {
        hotelName?: unknown;
        weekendIncludesFriday?: unknown;
        defaultHoldHours?: unknown;
        defaultOtaBankFeeBps?: unknown;
        maxDeskDiscountPercent?: unknown;
        bankTransferInfo?: unknown;
      };
      if (
        typeof hotelName !== 'string' ||
        typeof weekendIncludesFriday !== 'boolean' ||
        typeof defaultHoldHours !== 'number' ||
        typeof defaultOtaBankFeeBps !== 'number' ||
        typeof bankTransferInfo !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid hotel settings payload.' });
        return;
      }
      await updateHotelSettingsRecord({
        hotelName,
        weekendIncludesFriday,
        defaultHoldHours,
        defaultOtaBankFeeBps,
        maxDeskDiscountPercent: typeof maxDeskDiscountPercent === 'number' ? maxDeskDiscountPercent : null,
        bankTransferInfo,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update hotel settings.' });
    }
  });

  app.post('/api/owner/staff', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const { email, fullName, role, password } = req.body as {
        email?: unknown;
        fullName?: unknown;
        role?: unknown;
        password?: unknown;
      };
      const validRoles: Role[] = ['OWNER', 'FRONT_DESK', 'HOUSEKEEPING'];
      if (
        typeof email !== 'string' ||
        !email.includes('@') ||
        typeof fullName !== 'string' ||
        !fullName.trim() ||
        typeof role !== 'string' ||
        !validRoles.includes(role as Role) ||
        typeof password !== 'string' ||
        password.length < 8
      ) {
        res.status(400).json({ error: 'Email, full name, valid role, and password (min 8 chars) required.' });
        return;
      }
      await createOrInviteStaffRecord({
        email,
        fullName,
        role: role as Role,
        password,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.status(201).json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to provision staff account.' });
    }
  });

  app.patch('/api/owner/staff/:id', requireAuth, requireRole('OWNER'), async (req: AuthRequest, res) => {
    try {
      const userId = String(req.params['id'] ?? '');
      const { role, isActive } = req.body as { role?: unknown; isActive?: unknown };
      const validRoles: Role[] = ['OWNER', 'FRONT_DESK', 'HOUSEKEEPING'];
      if (typeof role !== 'string' || !validRoles.includes(role as Role) || typeof isActive !== 'boolean') {
        res.status(400).json({ error: 'Valid role and isActive flag required.' });
        return;
      }
      await updateStaffRoleRecord({
        userId,
        role: role as Role,
        isActive,
        actorId: req.staff!.id,
        actorEmail: req.staff!.email,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update staff account.' });
    }
  });

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pangandaran Hotel PMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
