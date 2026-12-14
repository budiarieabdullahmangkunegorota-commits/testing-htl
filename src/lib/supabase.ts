import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseConfigStatus {
  hasAuthConfig: boolean;
  hasAdminConfig: boolean;
  hasDatabaseUrl: boolean;
  hasJwksConfig: boolean;
}

function cleanEnvValue(raw: string | undefined): string {
  const val = raw?.trim() || '';
  if (!val) return '';
  // Reject masked dashboard copies (e.g., sb_secret_SEbcX••••••••) or placeholders
  if (val.includes('•') || val.includes('...') || val.startsWith('MY_')) {
    return '';
  }
  return val;
}

function isValidHttpUrl(value: string): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function getSupabaseUrl(): string {
  const url = cleanEnvValue(process.env['SUPABASE_URL']);
  return isValidHttpUrl(url) ? url.replace(/\/+$/, '') : '';
}

export function getSupabasePublishableKey(): string {
  return (
    cleanEnvValue(process.env['SUPABASE_PUBLISHABLE_KEY']) ||
    cleanEnvValue(process.env['SUPABASE_ANON_KEY'])
  );
}

export function getSupabaseSecretKey(): string {
  return (
    cleanEnvValue(process.env['SUPABASE_SECRET_KEY']) ||
    cleanEnvValue(process.env['SUPABASE_SERVICE_ROLE_KEY'])
  );
}

export function getSupabaseJwksUrl(): string {
  const explicit = cleanEnvValue(process.env['SUPABASE_JWKS_URL']);
  if (isValidHttpUrl(explicit)) return explicit;
  const url = getSupabaseUrl();
  return url ? `${url}/auth/v1/.well-known/jwks.json` : '';
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const url = getSupabaseUrl();
  const publishableKey = getSupabasePublishableKey();
  const secretKey = getSupabaseSecretKey();
  const databaseUrl = cleanEnvValue(process.env['DATABASE_URL']);
  const jwksUrl = getSupabaseJwksUrl();

  return {
    hasAuthConfig: Boolean(url && publishableKey),
    hasAdminConfig: Boolean(url && secretKey),
    hasDatabaseUrl: Boolean(databaseUrl),
    hasJwksConfig: Boolean(jwksUrl),
  };
}

let cachedAuthKeyPair = '';
let cachedAuthClient: SupabaseClient | null = null;
let cachedAdminKeyPair = '';
let cachedAdminClient: SupabaseClient | null = null;

export function getSupabaseAuthClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const publishableKey = getSupabasePublishableKey();
  if (!url || !publishableKey) return null;

  const keyPair = `${url}|${publishableKey}`;
  if (!cachedAuthClient || cachedAuthKeyPair !== keyPair) {
    cachedAuthKeyPair = keyPair;
    cachedAuthClient = createClient(url, publishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAuthClient;
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const secretKey = getSupabaseSecretKey();
  if (!url || !secretKey) return null;

  const keyPair = `${url}|${secretKey}`;
  if (!cachedAdminClient || cachedAdminKeyPair !== keyPair) {
    cachedAdminKeyPair = keyPair;
    cachedAdminClient = createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedAdminClient;
}
