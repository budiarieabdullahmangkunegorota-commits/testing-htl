# Security Specification — Pangandaran Hotel PMS (Sprint 1)

## 1. Data Invariants
1. **Strict RBAC Boundary**: Only verified `OWNER` users can mutate `hotel_settings`, `room_types`, `rate_rules`, `peak_overrides`, `addon_catalog`, `staff_invites`, or `users` roles.
2. **Anti-Tamper Immutability**: Hard deletes (`allow delete`) are unconditionally `false` across all collections. `audit_logs` are strictly append-only (`allow update, delete: if false`).
3. **Referential Integrity**: Every `rooms`, `rate_rules`, and `peak_overrides` creation verifies `exists(/databases/$(database)/documents/room_types/$(incoming().roomTypeId))`.
4. **Integer Rupiah & Pure WIB Dates**: Monetary rates are strictly non-negative integers (`is int`), and `PeakOverride` dates match `^\d{4}-\d{2}-\d{2}$`.
5. **Identity & Timestamp Integrity**: `AuditLog.actorId` must equal `request.auth.uid`, and `createdAt`/`updatedAt` must equal `request.time`.
6. **PII Isolation**: Staff emails and user profiles in `/users` and `/staff_invites` are never readable by unauthenticated or non-owner callers except for the user's own profile/invite.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read on Users**: Unauthenticated `get(/users/seed_owner)` -> Denied by `isSignedIn()`.
2. **Unverified Email Spoof**: Caller has `email == 'budiarieabdullahmangkunegorota@gmail.com'` with `email_verified == false` -> Denied by `isVerifiedUser()`.
3. **Self-Privilege Escalation on Create**: Signed-in non-owner tries to create `/users/{myUid}` with `role: "OWNER"` -> Denied (no valid OWNER invite).
4. **Role Mutation on Self Update**: `FRONT_DESK` user tries to update `/users/{myUid}` changing `role` to `"OWNER"` -> Denied (`isOwner()` required for user role updates).
5. **Front Desk Settings Tamper**: `FRONT_DESK` user tries to update `/hotel_settings/default` (`defaultHoldHours: 99`) -> Denied (`isOwner()`).
6. **Housekeeping Rate Override**: `HOUSEKEEPING` user tries to update `/rate_rules/sup_room_only` -> Denied (`isOwner()`).
7. **Shadow Ghost Field Injection**: `OWNER` creates `/room_types/custom` with extra ghost key `shadowAdmin: true` -> Denied by `keys().hasOnly(...)`.
8. **Orphan Room Creation**: `OWNER` creates `/rooms/999` referencing non-existent `roomTypeId: "DOES_NOT_EXIST"` -> Denied by `exists(...)`.
9. **Audit Log Tampering (Update)**: Even `OWNER` tries to update `/audit_logs/log1` -> Denied (`allow update: if false`).
10. **Audit Log Deletion**: Even `OWNER` tries to delete `/audit_logs/log1` -> Denied (`allow delete: if false`).
11. **Room Hard Delete**: `OWNER` tries to delete `/rooms/101` instead of deactivating (`isActive: false`) -> Denied (`allow delete: if false`).
12. **Path Variable Poisoning**: Caller passes 200-char ID or `/` / `$` characters in `/rooms/{roomId}` -> Denied by `isValidId(roomId)`.
