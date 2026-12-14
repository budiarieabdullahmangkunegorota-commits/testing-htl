# Product Requirements Document — Internal 50-Room Hotel PMS

## 1. Vision & Scope
An internal, tamper-resistant Property Management System (PMS) engineered for a 50-room hotel operating in Western Indonesia Time (**WIB / `Asia/Jakarta`**) and Indonesian Rupiah (**IDR** whole-integer `BigInt` accounting).

## 2. Property Inventory Baseline
- **Superior (`SUP`)**: Rooms `101–120` (20 rooms)
- **Superior Plus (`SUP_PLUS`)**: Rooms `121–130` (10 rooms)
- **Standard (`STD`)**: Rooms `201–220` (20 rooms)
- **Total**: 50 rooms across 3 categories.

## 3. Roles & Access Control (RBAC)
1. **OWNER**: Full administrative access to property settings, room inventory, rate rules, peak season overrides, fixed add-on prices, staff role assignments, and immutable audit logs.
2. **FRONT_DESK**: Reservation intake, check-in/out, folio & split payment collection, and shift handover (strictly blocked from Owner Settings).
3. **HOUSEKEEPING**: Room cleanliness status updates (`READY`, `CLEAN_UP`, `DIRTY`, `OUT_OF_ORDER`) and room notes (strictly blocked from Owner Settings and financial ledgers).

## 4. Non-Negotiable Operational Rules
- **Anti-Tamper**: Hard deletes (`DELETE`) are prohibited on bookings, payments, shifts, and audit logs. Deactivation (`isActive: false`) replaces deletion for rooms, room types, peak overrides, and add-ons. Every override or configuration change appends to `AuditLog`.
- **Money Precision**: All IDR amounts use `BigInt` whole integers (zero floating-point rounding).
- **WIB Calendar Dates**: Stay dates and peak season ranges use pure `YYYY-MM-DD` strings in `Asia/Jakarta` (WIB).

## 5. Sprint Roadmap
- **Sprint 1 (Current)**: Prisma PostgreSQL schema & seed, WIB/IDR shared kernel, Login & RBAC middleware, Owner Settings UI (Rooms & Types, Rate Rules, Peak Overrides, Fixed Add-ons, Hotel Settings, Staff Access, Audit Logs), and Modular Monolith scaffolding.
- **Sprint 2+**: Reservation grid & `BookingNightlyLock`, WhatsApp guest CRM, folio & split payments, shift handover, and Phase 2 OTA Channel Adapter.
