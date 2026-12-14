import { apiRequest, setAuthToken } from '../../lib/api-client.ts';
import type { Role, StaffUserDto } from '../../shared/types.ts';

export interface AuthBootstrapStatus {
  backendMode: 'prisma' | 'supabase-rest' | 'memory';
  supabaseAuthEnabled: boolean;
  needsInitialOwnerSetup: boolean;
}

export async function fetchAuthStatus(): Promise<AuthBootstrapStatus> {
  return apiRequest<AuthBootstrapStatus>('/api/auth/status');
}

export async function claimOwnerAccess(password: string): Promise<StaffUserDto> {
  const res = await apiRequest<{ token: string; user: StaffUserDto }>('/api/auth/claim-owner', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  setAuthToken(res.token);
  return res.user;
}

export async function signInStaff(email: string, password: string): Promise<StaffUserDto> {
  const res = await apiRequest<{ token: string; user: StaffUserDto }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setAuthToken(res.token);
  return res.user;
}

export function signOutStaff(): void {
  setAuthToken(null);
}

export async function createOrUpdateStaffMember(input: {
  email: string;
  fullName: string;
  role: Role;
  password: string;
}): Promise<void> {
  await apiRequest('/api/owner/staff', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateStaffUserRecord(
  userId: string,
  updates: { role: Role; isActive: boolean },
): Promise<void> {
  await apiRequest(`/api/owner/staff/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}
