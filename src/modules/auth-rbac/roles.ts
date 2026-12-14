import type { Role } from '../../shared/types.ts';

export const BOOTSTRAPPED_OWNER_EMAIL = 'budiarieabdullahmangkunegorota@gmail.com';

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: 'Owner',
  FRONT_DESK: 'Front Desk',
  HOUSEKEEPING: 'Housekeeping',
};

export const ROLE_CAPABILITIES: Record<Role, string[]> = {
  OWNER: [
    'owner_settings:read',
    'owner_settings:write',
    'inventory:manage',
    'pricing:manage',
    'staff:manage',
    'audit_logs:read',
    'front_desk:read',
    'housekeeping:read',
  ],
  FRONT_DESK: ['front_desk:read', 'housekeeping:read'],
  HOUSEKEEPING: ['housekeeping:read', 'housekeeping:update_status'],
};

export function hasRolePermission(role: Role, capability: string): boolean {
  return ROLE_CAPABILITIES[role]?.includes(capability) ?? false;
}

export function canAccessOwnerSettings(role: Role | null | undefined): boolean {
  return role === 'OWNER';
}

export function makeInviteDocId(email: string): string {
  return `inv_${email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_')}`.slice(0, 120);
}
