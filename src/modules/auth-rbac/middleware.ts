import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  getSupabaseAuthClient,
  getSupabaseConfigStatus,
  getSupabaseJwksUrl,
  getSupabaseUrl,
} from '../../lib/supabase.ts';
import type { Role } from '../../shared/types.ts';
import { findUserByEmailWithHash, findUserById } from '../data-store/pms-repository.ts';

export interface AuthenticatedStaff {
  id: string;
  email: string;
  fullName: string;
  role: Role;
}

export interface AuthRequest extends Request {
  staff?: AuthenticatedStaff;
}

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env['SESSION_SECRET']?.trim() || RUNTIME_FALLBACK_SECRET;
}

interface JwkEntry extends crypto.JsonWebKey {
  kid?: string;
  alg?: string;
}

let cachedJwks: { url: string; fetchedAt: number; keys: JwkEntry[] } | null = null;
const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;

async function fetchJwksKeys(jwksUrl: string): Promise<JwkEntry[]> {
  if (cachedJwks && cachedJwks.url === jwksUrl && Date.now() - cachedJwks.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cachedJwks.keys;
  }
  const res = await fetch(jwksUrl, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`JWKS fetch failed (${res.status})`);
  }
  const data = (await res.json()) as { keys?: JwkEntry[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  cachedJwks = { url: jwksUrl, fetchedAt: Date.now(), keys };
  return keys;
}

async function verifySupabaseJwtViaJwks(token: string): Promise<{ email: string } | null> {
  const jwksUrl = getSupabaseJwksUrl();
  const supabaseUrl = getSupabaseUrl();
  if (!jwksUrl) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header: { alg?: string; kid?: string };
  let payload: { email?: string; exp?: number; iss?: string; role?: string };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!header.alg || header.alg === 'none') return null;
  if (!payload.email || typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
    return null;
  }
  if (supabaseUrl && payload.iss && !payload.iss.startsWith(supabaseUrl)) {
    return null;
  }

  const keys = await fetchJwksKeys(jwksUrl);
  const matching = header.kid ? keys.filter((k) => k.kid === header.kid) : keys;
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(sigB64, 'base64url');

  const algorithm =
    header.alg === 'RS256' || header.alg === 'ES256'
      ? 'sha256'
      : header.alg === 'RS384' || header.alg === 'ES384'
        ? 'sha384'
        : header.alg === 'RS512' || header.alg === 'ES512'
          ? 'sha512'
          : header.alg === 'EdDSA'
            ? null
            : undefined;
  if (algorithm === undefined) return null;

  for (const jwk of matching) {
    try {
      const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
      const verified =
        header.alg.startsWith('ES')
          ? crypto.verify(
              algorithm,
              signingInput,
              { key: publicKey, dsaEncoding: 'ieee-p1363' },
              signature,
            )
          : crypto.verify(algorithm, signingInput, publicKey, signature);
      if (verified) {
        return { email: payload.email.toLowerCase() };
      }
    } catch {
      // Try next matching JWK
    }
  }
  return null;
}

export function issueSessionToken(user: AuthenticatedStaff): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: user.role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyLocalSessionToken(token: string): { sub: string; email: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest();
  const actualSig = Buffer.from(sigB64, 'base64url');
  if (expectedSig.length !== actualSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { sub: parsed.sub, email: parsed.email };
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token.' });
    return;
  }

  try {
    const cfg = getSupabaseConfigStatus();
    if (cfg.hasAuthConfig) {
      const sb = getSupabaseAuthClient()!;
      const { data, error } = await sb.auth.getUser(token);
      if (!error && data.user?.email) {
        const staffRecord = await findUserByEmailWithHash(data.user.email);
        if (!staffRecord || !staffRecord.isActive) {
          res.status(403).json({ error: 'Forbidden: Staff account inactive or unprovisioned.' });
          return;
        }
        req.staff = {
          id: staffRecord.id,
          email: staffRecord.email,
          fullName: staffRecord.fullName,
          role: staffRecord.role,
        };
        next();
        return;
      }
    } else if (cfg.hasJwksConfig && token.split('.').length === 3) {
      const jwksClaims = await verifySupabaseJwtViaJwks(token);
      if (jwksClaims) {
        const staffRecord = await findUserByEmailWithHash(jwksClaims.email);
        if (!staffRecord || !staffRecord.isActive) {
          res.status(403).json({ error: 'Forbidden: Staff account inactive or unprovisioned.' });
          return;
        }
        req.staff = {
          id: staffRecord.id,
          email: staffRecord.email,
          fullName: staffRecord.fullName,
          role: staffRecord.role,
        };
        next();
        return;
      }
    }

    const decodedLocal = verifyLocalSessionToken(token);
    if (!decodedLocal) {
      res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
      return;
    }

    const user = await findUserById(decodedLocal.sub);
    if (!user || !user.isActive) {
      res.status(403).json({ error: 'Forbidden: Account suspended or missing.' });
      return;
    }

    req.staff = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    };
    next();
  } catch (error) {
    console.error('Authentication check failed:', error);
    res.status(401).json({ error: 'Unauthorized: Session verification failed.' });
  }
};

export const requireRole = (...allowedRoles: Role[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.staff) {
      res.status(401).json({ error: 'Unauthorized: Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.staff.role)) {
      res.status(403).json({
        error: `Forbidden: Requires role ${allowedRoles.join(' or ')}. Current role: ${req.staff.role}.`,
      });
      return;
    }
    next();
  };
};
