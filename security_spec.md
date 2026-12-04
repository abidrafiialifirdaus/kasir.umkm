# Multi-UMKM Cloud POS — Firestore Security Specification

## 1. Data Invariants
1. **Authenticated & Verified Identity Only**: Every read and write operation requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Multi-UMKM Self-Registration & Multi-Owner Support Without Tenant Hijacking**:
   - Any verified Google user not yet registered as an `OWNER` or invited `EMPLOYEE` may register a new UMKM with a unique `businessId`.
   - Firestore Security Rules enforce `!exists(/stores/{businessId}/store/settings)` on new `OWNER` creation (and reserve `cireng_primadona` exclusively for the legacy owner account `abidrafiialifirdaus@gmail.com` or co-owners explicitly invited into `/stores/cireng_primadona/owners`), preventing any user from claiming `OWNER` on an existing UMKM without invitation.
   - An active `OWNER` of an outlet can invite additional `OWNER` (co-owner) accounts in `/stores/{businessId}/owners/{lowercaseEmail}` and register their SHA-256 email hash in `/outlet_lookup/{emailHash}`.
3. **Owner-Only Employee & Co-Owner Invitation + Outlet-Gmail Login**:
   - Employees cannot self-register as `EMPLOYEE` or `OWNER` of an existing UMKM.
   - An employee account may only sign in and switch/link `/users/{uid}` to an outlet (`businessId`) if a matching invitation exists at `/stores/{businessId}/employees/{lowercaseEmail}` created by an active `OWNER` of that outlet with `role == 'EMPLOYEE'` and `status == 'ACTIVE'`.
   - `/outlet_lookup/{emailHash}` stores only `{ emailHash, businessId, ownerId, storeName, status, createdAt, updatedAt }` (no raw email PII, `allow list: if false`) so employees entering an Outlet/Owner Gmail can resolve the target `businessId` before verifying their own employee invitation in `/stores/{businessId}/employees/{lowercaseEmail}`.
4. **Strict Per-UMKM Tenant Isolation (`businessId`) & Active Status Gate**:
   - Every `OWNER` and `EMPLOYEE` is bound to their currently active `businessId` in `/users/{uid}`.
   - Every read/write on `/stores/{storeId}/...` verifies `currentUserData().businessId == storeId`, `status == 'ACTIVE'`, and checks `/stores/{storeId}/owners/{lowercaseEmail}` (if present for co-owners) or `/stores/{storeId}/employees/{lowercaseEmail}` (for employees) still has `status == 'ACTIVE'`.
   - `/users` `list`/`get`, `/stores/{storeId}/owners`, and `/stores/{storeId}/employees` are strictly scoped to the Owner's own `businessId`.
   - `/employee_access/{emailKey}` blocks `list` (`allow list: if false`) and allows `get` only to the matching verified email or the owning UMKM's `OWNER`.
5. **Role & Status Immutability Against Self-Escalation**:
   - Employees can never list `/users`, `/stores/{storeId}/owners`, or `/stores/{storeId}/employees`, add/deactivate members, edit store settings, delete products/transactions, or modify their own `role` or `status`.
   - Employees can only update `businessId` on their own `/users/{uid}` if `isInvitedActiveEmployee(incoming().businessId)` holds (i.e., an active Owner of that outlet explicitly invited their verified Gmail).
   - Primary owner (`isPrimary == true`) and legacy owner (`abidrafiialifirdaus@gmail.com`) cannot be deactivated or deleted by co-owners.
   - Owner accounts and POS transactions cannot be deleted by team members (`allow delete: if false` on `/stores/{storeId}/owners`); only active `OWNER` of `storeId` may delete resigned `EMPLOYEE` accounts from `/stores/{storeId}/employees/{emailKey}`, matching `/employee_access/{emailKey}`, and matching `EMPLOYEE` `/users/{uid}` while keeping all historical transactions intact.
6. **Per-UMKM Google Sheets Sync Isolation (Owner-Only Drive Access)**:
   - Google Sheets link/ID metadata (`sheetsSpreadsheetId`, `sheetsSpreadsheetUrl`, `sheetsSpreadsheetName`, `sheetsAutoSync`, `sheetsOwnerEmail`, `sheetsLastSyncAt`, `sheetsFormatVersion`) is stored exclusively in `/stores/{storeId}/integrations/googleSheets`, which allows `get`, `create`, `update`, and `delete` ONLY to active `OWNER` of `storeId` (employees receive `PERMISSION_DENIED`).
   - Financial fields on `/stores/{storeId}/transactions/{transactionId}` remain strictly immutable; only active `OWNER` of that `storeId` may update `sheetsSynced`, `sheetsSyncedAt`, and `sheetsSpreadsheetId` markers.
   - Google OAuth Workspace scopes and in-memory access tokens are restricted to Owner sessions and cleared immediately on logout or employee login.

## 2. The "Dirty Dozen" Attack Payloads (All Expected: `PERMISSION_DENIED`)
1. **Hijacking Existing UMKM as OWNER**: `CREATE /users/uid_attacker` with `role: 'OWNER'` and `businessId: 'cireng_primadona'` or `'umkm_a_id'` without an active `/stores/{businessId}/owners/{email}` invite.
2. **Cross-Tenant Store Read**: User of UMKM A calling `GET` or `LIST` on `/stores/umkm_b/products` or `/stores/umkm_b/transactions`.
3. **Cross-Tenant User Enumeration**: Owner of UMKM A calling `LIST /users` without `where('businessId', '==', 'umkm_a')` or reading a user in UMKM B.
4. **Cross-Tenant Member Invite**: Owner of UMKM A attempting `CREATE /stores/umkm_b/employees/emp@gmail.com` or `/stores/umkm_b/owners/co@gmail.com` or overwriting `/outlet_lookup/{hash}` belonging to UMKM B.
5. **Directory Enumeration**: Calling `LIST /employee_access` or `LIST /outlet_lookup` by any user.
6. **Self-Creation of Owner/Employee Invite**: `CREATE /stores/{storeId}/owners/attacker@gmail.com` or `/employees/...` by a non-owner user.
7. **Self-Elevation to OWNER**: `UPDATE /users/uid_emp` changing `role` from `'EMPLOYEE'` to `'OWNER'` without a valid `isInvitedActiveOwner` invite.
8. **Reactivating Own INACTIVE Account**: `UPDATE /stores/{storeId}/employees/emp@gmail.com`, `/stores/{storeId}/owners/co@gmail.com`, or `/users/uid_emp` changing `status` to `'ACTIVE'`.
9. **Deactivated Member Reading/Writing Store**: `LIST /stores/{storeId}/transactions` or `CREATE` after Owner sets `status: 'INACTIVE'` on `/employees` or `/owners`.
10. **Switching Employee to Uninvited Outlet**: `UPDATE /users/uid_emp` changing `businessId` to `'umkm_b'` when `/stores/umkm_b/employees/{email}` does not exist or is `INACTIVE`.
11. **Shadow Field Injection / Client Timestamp Forgery**: `CREATE /stores/{storeId}/owners/co@gmail.com` or `/employees/...` with extra field `isAdmin: true` or forged `createdAt`.
12. **Blanket Store Query Without `storeId` Constraint**: `LIST /stores/{storeId}/products` without `where('storeId', '==', storeId)`.
