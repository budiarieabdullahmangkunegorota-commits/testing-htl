/**
 * Browser API client using an in-memory Authorization: Bearer token.
 * Tokens are never persisted to localStorage or sessionStorage.
 */

let accessTokenInMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  accessTokenInMemory = token;
}

export function getAuthToken(): string | null {
  return accessTokenInMemory;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (accessTokenInMemory) {
    headers.set('Authorization', `Bearer ${accessTokenInMemory}`);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!response.ok) {
    throw new Error(payload.error || `Request failed with status ${response.status}.`);
  }

  return payload;
}
