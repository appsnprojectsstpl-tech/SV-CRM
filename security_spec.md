# SV CRM Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document in every `crm_*` collection MUST have a valid `id` matching `^[a-zA-Z0-9_\-]+$` (max 128 chars), matching the Firestore path document ID.
2. Every document MUST bind `firebaseOwnerUid == request.auth.uid` on creation and preserve `firebaseOwnerUid` immutably on updates.
3. Every document MUST enforce server-time temporal integrity: `createdAt == request.time` on creation (immutable thereafter) and `updatedAt == request.time` on creation and updates.
4. No unauthenticated or unverified-email client (`email_verified != true`) may read, list, create, update, or delete any CRM document.
5. `allow list` MUST always evaluate `isAdmin() || existing().firebaseOwnerUid == request.auth.uid` — never a blanket `isSignedIn()` check.
6. Terminal states (`Closed - Converted` / `Closed - Not Converted` on Leads, `Closed Won` / `Closed Lost` on Opportunities, `Paid` on Referrals, `Completed` / `Aborted` on Campaigns) lock updates except via `isAdmin()` override.
7. Update requests MUST specify `affectedKeys().hasOnly(...)` per action and pass `isValid[Entity](incoming())`.

## 2. "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)
1. **Unauthenticated Lead Create**: `{ id: "ld-x", ... }` with `request.auth == null` -> DENIED.
2. **Unverified Admin Email Spoof**: `request.auth.token.email == "suriraja@gmail.com"`, `email_verified: false` -> DENIED.
3. **Shadow Field Injection on Lead Create**: Valid lead fields plus `{ isSuperAdmin: true }` -> DENIED (`hasOnly` rejects ghost key).
4. **Identity Spoofing on Create**: `firebaseOwnerUid: "another-uid-999"` != `request.auth.uid` -> DENIED.
5. **Immutable Timestamp Tampering on Create**: `createdAt` set to a client past timestamp instead of `request.time` -> DENIED.
6. **Immutable Field Modification on Update**: Updating `firebaseOwnerUid` or `createdAt` on an existing Lead -> DENIED.
7. **Path / Resource Poisoning**: Creating `/crm_leads/../../evil` or 500-char ID or 5000-char `Name` -> DENIED (`isValidId` & `.size()` limits).
8. **Blanket Collection Query by Non-Owner**: Non-owner attempting `list` on `/crm_leads` without matching `firebaseOwnerUid` -> DENIED.
9. **Terminal State Mutation**: Non-admin attempting to edit a `Closed Won` Opportunity or `Closed - Converted` Lead -> DENIED.
10. **Invalid Field Type (Value Poisoning)**: Passing `Amount: "unlimited"` or `IsConverted: "yes"` -> DENIED (`is number` / `is bool` check).
11. **Shadow Audit Tampering**: Non-admin attempting to `delete` or `update` an immutable `crm_audit_logs` entry -> DENIED (`allow update, delete: if false` for non-admin).
12. **Unauthorized Seed Sentinel Overwrite**: Unauthenticated or non-owner writing `/crm_meta/seed_status` with arbitrary keys -> DENIED.
