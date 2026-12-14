/**
 * Payload-First Security Rule Verification Suite (Dirty Dozen)
 * Validates structural and RBAC invariants against firestore.rules.
 */

export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on /users/seed_owner', collection: 'users', operation: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email spoof on bootstrapped owner', collection: 'hotel_settings', operation: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Self-privilege escalation creating OWNER user doc', collection: 'users', operation: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'FRONT_DESK updating own role to OWNER', collection: 'users', operation: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'FRONT_DESK mutating hotel_settings/default', collection: 'hotel_settings', operation: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'HOUSEKEEPING mutating rate_rules', collection: 'rate_rules', operation: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow ghost field injection on room_types', collection: 'room_types', operation: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Orphan room creation with invalid roomTypeId', collection: 'rooms', operation: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'OWNER updating immutable audit_logs', collection: 'audit_logs', operation: 'update', expected: 'PERMISSION_DENIED' },
  { name: 'OWNER deleting immutable audit_logs', collection: 'audit_logs', operation: 'delete', expected: 'PERMISSION_DENIED' },
  { name: 'OWNER hard-deleting room instead of soft deactivate', collection: 'rooms', operation: 'delete', expected: 'PERMISSION_DENIED' },
  { name: 'Path variable poisoning with >128 chars or slashes', collection: 'rooms', operation: 'create', expected: 'PERMISSION_DENIED' },
] as const;
