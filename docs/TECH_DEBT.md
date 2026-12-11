# Tech Debt & Code Quality Progress Log

Living backlog of code-quality issues found during reviews. Fixes are **not** done in order. They happen alongside feature work.

## How tracking works (even if this doc is forgotten)
1. **Every item has a stable ID** (e.g. `BE-01`, `MOB-03`). Put the ID in the commit message when fixing: `fix(ledger): move writes into tx [BE-01]`.
   Later: `git log --oneline --grep='BE-01'` shows when/where it was fixed.
2. **Every item has a `Check:`** command or observable condition that tells whether the issue still exists. To re-audit, re-run the checks; anything that no longer reproduces is fixed even if nobody ticked it.
3. When an item is fixed, set `Status` to `✅ Fixed YYYY-MM-DD (commit/version)`. If found fixed during an audit, write `✅ Verified fixed YYYY-MM-DD (by audit)`.
4. New findings go in a new dated **Review** section with fresh IDs. Never reuse an ID.

**Status legend:** 🔴 Open · 🟡 In progress · ✅ Fixed · ⚪ Won't fix (give reason)

---

## Audit log
| Date | Event | Notes |
| :--- | :--- | :--- |
| 2026-11-24 | Review #1: Whole codebase (backend + web) | Overall ~6/10. Items `BE-*`, `WEB-*`, `REPO-*` |
| 2026-11-25 | Review #2: Android app (`mobile/`) | Items `MOB-*` |
| 2026-11-25 | Review #3: Orders UI/UX (web) | Items `ORD-*`. Decision: Android-first; web in maintenance mode (see `docs/ANDROID_ROADMAP.md`) |
| 2026-11-25 | Fixed BE-01, BE-02, BE-03, ORD-15 · found BE-11, BE-12 | Step 2 (backend readiness) of `docs/ANDROID_ROADMAP.md` |
| 2026-11-25 | Decision: contacts written on the phone, not via server-side Google sync | Items BE-13 [API], MOB-10 [App brief] |
| 2026-11-25 | Fixed BE-12, EXP-01; LAB-01 (API + web) | Expenses/labour/purchases ledger now transactional |
| 2026-11-25 | Fixed BE-13 (full Google sync removal) · found BE-14, BE-15 | |
| 2026-11-25 | BE-04 mitigated (warn, never block) · found OPS-01 (server JWT secret, deferred) | Local `backend/.env` got a fresh random secret. Decision: keep deployments running as before |
| 2026-11-25 | Fixed ORD-01, ORD-02, ORD-05 | Production backend Docker image built and booted locally with the legacy secret: starts normally |
| 2026-11-25 | Fixed ORD-03 | First schema change of this work: additive migration (nullable column + unique index) |
| 2026-11-25 | Fixed BE-11 · added `GET /api/health` (public: API + DB check) | orders e2e 10/10 |
| 2026-11-25 | Stage system (ORD-06 `stage`, ORD-04 `allowedStatusChanges`) and the ORD-16 fix added, then **reverted at the owner's request** | Statuses stay as before; found ORD-16 remains open |
| 2026-11-25 | Fixed MOB-09 (CEO tasks → `ceo-tasks/`) | Start of Step 3 (app foundation) |
| 2026-11-25 | Fixed MOB-04, MOB-06, MOB-07; MOB-05 in progress | `mobile/` is now the Zenkar app: Expo Router + TypeScript, tabs scaffolded, expo-doctor 21/21 |
| 2026-11-25 | Expenses inventory for the app · fixed EXP-03, EXP-04 · found EXP-02, ORD-19 | Second additive migration (`expenses.idempotency_key`) |
| 2026-11-25 | **Deployed `cd3dabc` to staging and production** (backend + web; migration `add_expense_idempotency_key`; ships ORD-18, EXP-03, EXP-04, orders outstanding total, expense list account/category counts, payee removal) | Backups first (`~/zenkar-backups/<env>/backup_*_20261125-1342*/1344*.sql`). Staging: expenses API suite 10/10 + orders details 9/9 (test rows removed). Production: read-only checks only: health ok, orders/expenses/payments counts unchanged, +4 ledger rows = two labour payments a user entered at 13:42 UTC; all Nov expenses carry their paid-from account; paid orders show FULLY_PAID/PARTIALLY_PAID |
| 2026-11-25 | Fixed MOB-11, MOB-03, MOB-13 · found ORD-20, ORD-21, ORD-22 | Estimates in the app's order module; estimate rules moved to `packages/shared/src/estimateHelpers.js` (web re-exports) |
| 2026-11-26 | **Deployed `ecdb227` to staging and production** (backend + web; no migration). Ships the shared estimate rules move (web unchanged), the owner's web formatting commit and deploy docs | Backups first (`~/zenkar-backups/<env>/backup_*_20261126-0701*/0703*.sql`). Staging: expenses suite 10/10, order details 9/9 (test data removed). Production: read-only checks, counts identical before/after. Android: production APK build started (versionCode 3, channel `production`) |
| 2026-11-26 | BIO-01 started: eSSL K21 Pro fingerprint device over ZKTeco ADMS push | Plan + status: `docs/BIOMETRIC_INTEGRATION.md`. Android app paused (see `docs/ANDROID_ROADMAP.md`) |
| 2026-11-26 | **Deployed `4b9b3da` (BIO-02: punches → attendance) to staging and production** at the owner's request; migration `attendance_source` | Prod counts identical before/after; all 13,041 attendance rows `manual`. Found OPS-04 (server restarted abruptly at 08:04 UTC, before this deploy); the K21 stopped polling after it |
| 2026-11-25 | Fixed MOB-02; MOB-08 partly | `packages/shared`: one estimation engine for web + Android, golden-tested |
| 2026-11-25 | Zenkar app upgraded to **Expo SDK 58** (RN 0.88, React 19.3) at the owner's request | expo-doctor 20/20, tsc clean, Android bundle OK. `ceo-tasks/` still on SDK 57 |
| 2026-11-25 | MOB-01 in progress: login, API client, offline cache | API client checked against a real backend: 9/9 |
| 2026-11-25 | **Deployed `8c4303e` to staging and production** (backend + web; migration `add_order_idempotency_key`) | Via `sudo deploy/deploy_remote.sh <env>` on the server. DB backups taken first (staging 2.5 MB, prod 3.2 MB in `~/zenkar-backups/`). Prod data identical before/after. Smoke tests pass on both; idempotency write-tested on staging only. Found OPS-02, OPS-03 |

---

## Review #1: Whole codebase (2026-11-24)

Summary: Good stack and structure (NestJS + Prisma + Postgres, React 19 + React Query, `Decimal` money columns, decent test count). Problems are discipline issues, not design issues.

### P1: Data integrity

#### BE-01 · Ledger writes can silently fail
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=BE-01`). `LedgerService` methods take an optional `tx`; all order/payment ledger writes (create, update, addPayment, syncPayments, remove, attachItemEstimate) now run inside the same transaction via `syncOrderLedger` / `recordPaymentLedger`. Ledger failures now roll back the change and return an error. **Behaviour change:** editing an order or payment dated inside a closed books period (`booksClosedDate`) is now rejected instead of silently skipping the ledger. · **Found:** 2026-11-24
- **Still open (same pattern, other modules):** expenses, labour and purchases still write ledger entries outside their transactions → tracked as BE-12.
- **Where:** `backend/src/orders/orders.service.ts` (~L758–829, `recordDoubleEntry` calls)
- **Problem:** Ledger entries for orders/payments are written outside the order's `$transaction`; errors are caught and only logged. An order/payment can save while its ledger entry doesn't, so the books drift silently.
- **Fix:** Pass `tx` into `LedgerService` methods and write inside the same transaction; let failures roll back.
- **Check:** `grep -n "Failed to record payment ledger\|Failed to update ledger" backend/src/orders/orders.service.ts` → should return nothing (or the catch should rethrow).

#### BE-02 · Order unit-test mocks out of date for LedgerService
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=BE-02`). Real ledger mock + tests asserting entries are written with the transaction client, rollback on ledger failure, and no revenue for ENQUIRED orders. · **Found:** 2026-11-24
- **Where:** `backend/src/orders/orders.service.spec.ts`
- **Problem:** Tests pass while logging `ledgerService.deleteEntriesForSource is not a function`. The ledger path is untested and the swallowed errors (BE-01) hide it.
- **Check:** `cd backend && npx jest src/orders 2>&1 | grep "is not a function"` → should return nothing.

#### BE-03 · Quick-sale customer creation runs outside the order transaction
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=BE-03`). Resolved differently from the suggested fix: `customersService.create` can call the Google Contacts API, which must not run inside a DB transaction (it was being called *inside* the transaction callback, risking Prisma's 5s interactive-transaction timeout). It now runs explicitly **before** the order transaction; if the order fails, the customer remains as a normal record (no orphaned ledger/order data). · **Found:** 2026-11-24
- **Where:** `orders.service.ts` `create()`, call to `customersService.create(...)`
- **Problem:** If the order fails afterwards, orphan customers/contacts remain.
- **Fix:** Let `CustomersService.create` accept a `tx` client.
- **Check:** The comment "runs outside the current transaction" is gone, and `customersService.create` receives `tx`.

#### BE-11 · Creating an order item with an unlisted product (`productId: 0`) crashes; 14 e2e tests fail
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=BE-11`). Chose "reject": an unknown product name now gets a clear 400 ("Product "X" does not exist. Select it from the list or create it first.") instead of a 500, matching the web's strict product selection (its "+ Create" opens the product form, which sets a category). Matching an existing product by name still works. `orders.e2e` now uses a real fixture product: 10/10 pass (was 1/10), including close-with-write-off. `strict_orders`: 19/21 (was 16/21); the remaining 2 are rule questions in BE-15. **App brief:** the order form must create products through the product form, never by free-typed name. · **Found:** 2026-11-25
- **Where:** `backend/src/orders/orders.service.ts` `processItems` → `tx.product.create(...)` without `category`
- **Problem:** `Product.category` is now required, but the on-the-fly product creation path doesn't set one → `PrismaClientValidationError: Argument category is missing` (500). The web form blocks unlisted products, so users likely don't hit it, but `test/orders.e2e-spec.ts` and `test/strict_orders.e2e-spec.ts` fail 14/31 tests because of it (identical before and after the BE-01 change).
- **Fix:** Either assign a default "Uncategorised" category or reject unlisted products with a 400; update the e2e tests accordingly.
- **Check:** `cd backend && npx jest --config ./test/jest-e2e.json --runInBand test/orders.e2e-spec.ts test/strict_orders.e2e-spec.ts test/inventory-flow.e2e-spec.ts` → all pass. (`inventory-flow` also fails 4/4 from step 1 "Create Inventory Tracked Product", likely the same category requirement; confirm when fixing.)

#### BE-12 · Expenses, labour and purchases write ledger entries outside their transactions
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=BE-12`). Every ledger write in these services now passes the transaction client, and errors propagate (no more `try/catch` + `console.error`). Covered: expense create/update/delete; labour daily view (whole day in one transaction, 30s timeout), settlement, payment, labourer rename; purchase create/update/delete (`update` was also deleting ledger entries with `this.prisma` *inside* its transaction callback). Labour payments with an unknown `accountId` are now rejected (400) instead of being saved without a ledger entry. Verified: expenses + labour e2e 21/21 pass against the real DB, identical to before the change. · **Found:** 2026-11-25
- **Where:** `backend/src/expenses/expenses.service.ts`, `backend/src/labour/labour.service.ts`, `backend/src/purchases/purchases.service.ts`
- **Fix:** Same pattern as BE-01: pass `tx` into `LedgerService` methods (already supported).
- **Check:** every `ledgerService.recordDoubleEntry(` / `deleteEntriesForSource(` call in those files passes a `tx` argument.

#### BE-13 · Remove server-side Google Contacts sync; customer creation must not depend on it
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=BE-13`). User chose full removal now (2026-11-25), accepting that the web loses Google import/push until the app ships MOB-10. Removed: Google OAuth routes (`/auth/google*`), `ContactsSyncService` (hourly *import* of Google contacts into the app, which this item originally missed), push-to-Google on contact create/update, `POST /contacts/import`, the "Google account not linked" 403 on contact create/edit, `GOOGLE_SYNC_REQUIRED` on customer create/update, `skipGoogleSync` everywhere, web Connect/Sync/status UI and retry prompts, and deps `googleapis`, `passport-google-oauth20`, `@types/passport-google-oauth20`, `gcp-metadata`. **Behaviour change:** a customer with a valid phone is now *always* linked to a Contact (found by formatted phone or created); previously "save without sync" created the customer with no contact. **Left in place:** DB columns `users.google_refresh_token`, `users.last_sync_at`, `contacts.google_id` → BE-14. **Ops:** `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / callback env vars on the servers are now unused; the OAuth client in Google Cloud Console can be deleted. · **Found:** 2026-11-25 · **Tag:** [API] · *(decision: contacts are written on the phone instead, see MOB-10)*
- **Where:** `backend/src/customers/customers.service.ts` (throws `GOOGLE_SYNC_REQUIRED` / 424 at ~L74 on create and ~L260 on the "upgrade local customer" path), `backend/src/contacts/contacts-sync.service.ts`, `backend/src/auth/google.strategy.ts` + `google.guard.ts`, deps `googleapis`, `passport-google-oauth20`, `@types/passport-google-oauth20`; `skipGoogleSync` flags in DTOs, `orders.service.ts`, `frontend/src/pages/CustomerForm.jsx`, `QuickSale.jsx`
- **Problem:** Creating a customer with a phone number fails with `GOOGLE_SYNC_REQUIRED` unless the user linked Google or `skipGoogleSync` is set. The web handles it by catching the error, showing a confirm dialog and retrying with `skipGoogleSync: true`. The Android app shouldn't need to know about this flag.
- **Fix:** Creating a customer just saves the record (plus the Contact row for dedupe by formatted phone). Delete the Google sync code, the OAuth strategy and the dependencies; drop `skipGoogleSync` from DTOs and web callers. Check the `googleRefreshToken` user column before dropping it in a migration.
- **Check:** `grep -rn "GOOGLE_SYNC_REQUIRED\|skipGoogleSync\|googleapis" backend/src frontend/src backend/package.json` → nothing.

#### EXP-01 · Editing an expense could silently move it to Cash
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=EXP-01`) · **Found:** 2026-11-25 · **Tag:** [API]
- **Where:** `backend/src/expenses/expenses.service.ts` `updateExpense`; `frontend/src/pages/ExpenseForm.jsx`
- **Problem:** The expense row doesn't store its payment account (only the ledger credit entry does). Update used `paymentAccountId || CASH`, so any edit that didn't resend the account moved the expense to Cash. The web edit form didn't preload the account, so users had to remember and re-pick it.
- **Fix:** Update keeps the existing ledger credit account unless a new one is sent; `GET /expenses/:id` now returns `paymentAccountId`; the web form preloads it.
- **Check:** unit test `keeps the original payment account when an edit does not send one`.

#### EXP-02 · Expense "method" is always CASH, so analytics by payment method is meaningless
- **Status:** 🔴 Open · **Found:** 2026-11-25 · **Tag:** [API]
- **Where:** `backend/src/expenses/expenses.service.ts` (`method: data.paymentMethod || 'CASH'`), `getExpenseAnalytics` `byPaymentMethod`
- **Problem:** No client sends `paymentMethod`; the account an expense was paid from lives only on its ledger credit entry (EXP-01). Local copy of the data (2026-11-25): all 680 expenses have `method = 'CASH'`, so the analytics "by payment method" breakdown always shows 100% Cash.
- **Fix:** Derive the breakdown from the ledger credit account (or store `payment_account_id` on the expense row and backfill from the ledger). The app shows the real account from `GET /expenses/:id` meanwhile.
- **Check:** analytics `byPaymentMethod` matches the ledger credit accounts for the same period.

#### EXP-03 · "Created by / edited by" never recorded on expenses (and saved estimates, suppliers)
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=EXP-03`) for new records; old rows stay NULL · **Found:** 2026-11-25 · **Tag:** [API]
- **Where:** `expenses.controller.ts`, `saved-estimates.controller.ts`, `suppliers.controller.ts` (and a fallback in `products.controller.ts`)
- **Problem:** The JWT strategy puts the user on `req.user.userId`, but these controllers read `req.user.id` (always undefined). Local data: 0 of 680 expenses have `created_by_id`. Nothing filtered on these ids, so fixing them changes no visible behaviour except attribution.
- **Fix:** Read `req.user.userId` everywhere.
- **Check:** `grep -rn "req.user?\?.id\b" backend/src --include=*.controller.ts` → nothing; unit test `passes the logged-in user (req.user.userId)`.

#### EXP-04 · Retried / double-tapped expense saves create duplicates
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=EXP-04`) · **Found:** 2026-11-25 · **Tag:** [API]
- **Where:** `POST /expenses`
- **Problem:** Same as ORD-03: a phone on a weak signal retries, or the user taps Save twice, and two expenses (two ledger pairs) are written. Also the payee (Recipient) was created outside the save transaction, so a failed save could leave a stray payee.
- **Fix:** Optional `Idempotency-Key` header (additive migration: nullable `expenses.idempotency_key` + unique index); helpers shared with orders in `backend/src/common/idempotency.ts`. Payee lookup/creation moved into the transaction (create and update). The web keeps working without sending a key.
- **Check:** unit tests in `expenses.idempotency.spec.ts`; live check on the local DB: two simultaneous saves + one retry with the same key → one expense, one ledger pair.

#### LAB-01 · Daily labour entries inside a settled period were skipped silently
- **Status:** 🟡 API + web fixed 2026-11-25 (`git log --grep=LAB-01`); app must handle it · **Found:** 2026-11-25 · **Tag:** [API] + [App brief]
- **Where:** `backend/src/labour/labour.service.ts` `updateDailyView`; `frontend/src/pages/Labour/LabourEntry.jsx`
- **Problem:** Entries dated on/before a labourer's last settlement were skipped with `continue`, and the API still returned `{ success: true }`, so the screen said "Updated Successfully!" for data that wasn't saved.
- **Fix:** The API returns `{ success: true, skipped: [labourerIds] }`; the web shows which labourers weren't saved. **App brief:** the Android daily-entry screen must show the same, ideally locking settled rows before the user types.
- **Check:** unit test `reports labourers skipped because the date is inside a settled period`.

#### BE-14 · Drop unused Google columns
- **Status:** 🔴 Open · **Found:** 2026-11-25 · *(follow-up to BE-13; destructive migration, needs explicit OK)*
- **Where:** `backend/prisma/schema.prisma`: `User.googleRefreshToken`, `User.lastSyncAt`, `Contact.googleId`
- **Fix:** Prisma migration dropping the columns once the Android app's contact writing (MOB-10) is live and nobody wants the Google mapping back.
- **Check:** `grep -n "googleRefreshToken\|lastSyncAt\|googleId" backend/prisma/schema.prisma` → nothing.

#### BE-15 · Stale / data-dependent e2e tests
- **Status:** 🔴 Open · **Found:** 2026-11-25
- **Problems:** `test/contacts.e2e-spec.ts` expects `GET /contacts` to return an array, but it returns paginated `{ data, meta }` (2 failures). `test/robustness.e2e-spec.ts` setup creates a product category with a fixed name and crashes with a unique-constraint error once that name exists in the DB from an earlier run (whole suite fails). Also see BE-11 for orders/strict_orders/inventory-flow.
- **Fix:** Update assertions to `response.body.data`; use unique names (timestamp suffix) or upsert in test setup; ideally run e2e against a throwaway DB, not the dev DB.
- **Update 2026-11-25:** fixed format drift in `strict_orders` (uppercase status enum, paginated contacts, longer advance note) and `orders.e2e` (uppercase status, E.164 phone). **Still open, needs a decision (code or test is wrong?):** (1) `strict_orders` expects creating a *contact without a phone* to be rejected; the API allows it. (2) It expects a *customer name shorter than 6 characters* to be rejected; the API allows it. (3) `inventory-flow.e2e-spec.ts` tests an `isInventoryTracked` product flag that no longer exists anywhere in the code; delete or rewrite the suite. (4) `contacts.e2e` / `robustness.e2e` as above.
- **Check:** `cd backend && npx jest --config ./test/jest-e2e.json --runInBand` → all suites pass on a DB that already ran them once.

### P2: Security

#### BE-04 · Hardcoded JWT / Google secret fallbacks
- **Status:** 🟡 Mitigated 2026-11-25 (`git log --grep=BE-04`). **Decision (2026-11-25): deployments must keep running exactly as before; secrets get fixed later.** So `src/auth/jwt-secret.ts` `getJwtSecret()` never blocks startup: a missing secret still falls back to the legacy value, and a missing / public-default / short secret logs a loud `INSECURE` warning on every boot. The fallback string now lives in one place (`LEGACY_DEFAULT_SECRET`) instead of two. The Google fallback went with BE-13. e2e tests load `.env` (`setupFiles: dotenv/config`). **To finish:** after OPS-01, remove the fallback and make `getJwtSecret()` throw. · **Found:** 2026-11-24
- **Where:** `backend/src/auth/auth.module.ts:17`, `jwt.strategy.ts:12`, `google.strategy.ts:11`
- **Problem:** `JWT_SECRET || 'dev_secret_key_change_me'`. If the env var is missing in prod, anyone can forge tokens.
- **Fix:** Fail fast at startup if unset (ConfigService + validation).
- **Check:** `grep -rn "dev_secret_key_change_me\|dummy_client_secret" backend/src` → nothing.

#### OPS-01 · Server `.env` very likely uses the public default JWT secret
- **Status:** ✅ Fixed 2026-11-27 · **Found:** 2026-11-25
- **Was:** neither server's `.env` had `JWT_SECRET`, so both used the public legacy default, and a token from staging was also valid on production.
- **Done:** each environment's `.env` got its **own** random key (`openssl rand -base64 48`, generated on the server and never displayed). `.env` files are now mode 600; the earlier versions are in `~/env-backups/`. Both redeployed.
- **Verified:** no `INSECURE` warning at start-up; a token signed with the old default → 401; a staging token on production → 401; a fresh login → 200; prod counts unchanged. Everyone was logged out once. `GOOGLE_CLIENT_*` are still in the `.env` files (BE-13).
- **Why:** The local `backend/.env` had `JWT_SECRET=dev_secret_key_change_me` (the old code fallback, visible in git history), and `deploy/DEPLOYMENT_REFERENCE.md` says to SCP the local `.env` to the server. If prod has that value, anyone who knows it can forge a login token. The backend keeps starting regardless (BE-04 only warns).
- **Also:** production and staging both use `env_file: ../../.env`; check whether they share one file and secret (a staging token would then work on prod). Use a different secret per environment.
- **Fix (on the server, per environment):** `openssl rand -base64 48` → set `JWT_SECRET=...` in that environment's `.env` → deploy. Rotating logs everyone out once (tokens last 7 days). Remove the now-unused `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` while there (BE-13).
- **Check (on the server):** `grep -c '^JWT_SECRET=dev_secret_key_change_me' <path>/.env` → `0` for every environment, and the backend container stays up after deploy.

#### OPS-02 · Production accepts the documented default admin password
- **Status:** ✅ Fixed 2026-11-27 · **Found:** 2026-11-25 (post-deploy smoke test)
- **Done:** the owner confirmed `admin` is unused. On production and staging it got a random 48-byte password, bcrypt-hashed inside the backend container and never stored or shown, so the account stays (records keep their links) but cannot log in. `admin`/`admin123` → 401 on both. `prisma/seed.ts` only creates `admin` when it is missing and deploys don't run it, so it can't come back. `TEST_CREDENTIALS.md` now says the password is for local databases only. There is no change-password screen yet; the family accounts' passwords were not checked.
- **Problem:** `admin` / `admin123` (written in the repo's `TEST_CREDENTIALS.md`, REPO-01) logs into **production**. Combined with OPS-01 (prod has no `JWT_SECRET`, so it uses the public default), anyone who reads the repo can get in.
- **Fix:** change the admin password on prod (and staging), then OPS-01. Remove `TEST_CREDENTIALS.md` (REPO-01).
- **Check:** `POST https://order.zenkar.in/api/auth/login` with admin/admin123 → 401.

#### OPS-04 · Cloud server restarts abruptly
- **Status:** 🔴 Open · **Found:** 2026-11-26 · **Tag:** [Ops]
- **What:** `last -x` shows reboots at 2026-11-25 17:26 and 20:23 UTC and 2026-11-26 08:04 UTC; the previous boot's journal ends mid-activity (07:57) with no shutdown sequence, so it was a crash, power loss or provider-side hard reset, not a clean reboot. Containers come back on their own (restart policies), but requests in flight fail and the fingerprint device (K21 Pro) stopped polling after the 08:04 restart until it was restarted itself.
- **Next:** check the hosting provider's console / status for the VPS (maintenance, OOM, host migration); `journalctl -b -1 -p err`; consider an Uptime Kuma check on `/api/health` and on the device's last-seen time.
- **Investigation (2026-11-27, read-only):**
  - **Long-standing, not new:** `last -x` holds **260 boots**, about one every 1–2 days since at least late September 2026, and **none has a shutdown record**.
  - **Same shape every time:** the logs stop mid-activity with no kernel error. There is no OOM, panic, hung task, lockup or disk error, and memory pressure is near zero (3.8 GB RAM, about 1.4 GB used). The machine then boots fresh **about 7 minutes later**: 05:03→05:10 (11-23), 14:40→14:47 (11-24), 17:19→17:26 and 20:16→20:23 (11-25), 07:57→08:04 (11-26). nginx traffic confirms the server was up until those last lines.
  - This looks like the VM **freezing or being hard-reset from the host** (KVM/QEMU, 1 vCPU), with the host restarting it after a timeout. Nothing in the guest asks for a reboot: unattended-upgrades does not reboot, there is no reboot cron, and `/var/run/reboot-required` is absent.
  - **The server has never been updated:** the kernel is still `6.8.0-31` (the Ubuntu 24.04 release kernel, April 2024), `6.8.0-124` is available, and **345 packages** are upgradable.
  - Note: `journalctl --list-boots` "last entry" times are wrong for older boots; use the tail of `journalctl -b <n>` instead.
- **Fix plan:**
  1. Ask the provider to check the host and VM logs at the crash times above. A host-side reset can only be explained by them.
  2. Planned update (`apt full-upgrade` with the new kernel) plus one reboot at a quiet hour. About 3 minutes of downtime; containers come back on their own.
  3. Alerts from **outside** this server: Uptime Kuma runs on it, so it cannot report the server being down. Also a device "last heard" check.
  4. If freezes continue on the new kernel: `kernel.panic` / `softdog` watchdog so a freeze reboots in seconds instead of about 7 minutes, and/or a move to another host or plan.
- **Progress (2026-11-27):**
  - **Update scheduled** at the owner's request for **2026-11-27 23:00 IST** (17:30 UTC). It runs as systemd timer `zenkar-server-update.timer`, which survives a crash before then, using `/usr/local/sbin/zenkar-server-update.sh`.
  - The script runs `pg_dump` of production and staging first and aborts if a backup fails. It then runs `apt full-upgrade` (356 packages, none removed in the dry run, configs kept), disables the timer, and reboots **only if the upgrade succeeded**.
  - Log: `/home/vishwa/server-update-20261127.log`.
  - **2026-11-27: did not run.** The VM froze again (last log line 17:24 UTC, booted 17:31, the same ~7-minute pattern) and was down at 17:30, so the timer (`Persistent=false`) missed. Nothing was changed; still kernel `6.8.0-31`. The freeze came at a quiet time with nothing special running, which again points at the host. Needs a new time.
  - **Monitoring:** the owner's Uptime Kuma on the shop **Raspberry Pi** runs outside the server and can watch it. Added `GET /api/health/devices` (`65ac44f`, **deployed to staging and production 2026-11-27 as `211533c`**; prod counts identical before/after), which returns 503 when an enabled fingerprint device is silent for more than `maxMinutes` (default 10).
- **2026-12-09/10: major outage (~17 h, ~12 h 40 m fully down).** Disk on the old host stalled; Ezerhost migrated the VM twice (ticket #072937). Full measured timeline vs. ticket: `docs/incidents/2026-12-09_ezerhost-outage.md`. Since then: hourly Pi backups + read-only local copy (`deploy/pi/`). **Owner decision: if it repeats, move provider.**
- **Check:** `last -x reboot` shows no unplanned reboots for a week.

#### OPS-03 · Deployment procedure doc doesn't match how the servers actually run
- **Status:** 🔴 Open · **Found:** 2026-11-25
- **Problem:** `deploy/deployment_procedure.md` says `cd ~/zenkar_platform_<env> && sudo docker compose pull/up`, which uses the untracked **root** `docker-compose.yml` on the server. The running containers were started from `deploy/<env>/docker-compose.yml` by `deploy/deploy_remote.sh` (the two files differ), which also takes the DB backup. The script must run with `sudo` (`~/zenkar-backups/staging` is root-owned). `docker compose pull` also refreshes `postgres:15-alpine`, so the DB containers get recreated on deploys (data is in volumes; verified intact 2026-11-25).
- **Fix:** document `ssh vishwa@<server> 'cd ~/zenkar_platform_<env> && sudo bash deploy/deploy_remote.sh <env>'` as the deploy step; remove or align the root compose files on the server; consider pinning the Postgres image (e.g. `postgres:15.20-alpine`) so DB containers only change deliberately.
- **Check:** procedure doc and the containers' `com.docker.compose.project.config_files` label point to the same file.

#### BE-05 · CORS wide open
- **Status:** 🔴 Open · **Found:** 2026-11-24
- **Where:** `backend/src/main.ts` (`app.enableCors()` with no options)
- **Check:** `grep -n "enableCors()" backend/src/main.ts` → nothing (should have an `origin` list).

#### BE-06 · `$queryRawUnsafe` in dashboard
- **Status:** 🔴 Open · **Found:** 2026-11-24
- **Where:** `backend/src/dashboard/dashboard.service.ts:19`
- **Problem:** Safe today (bound param), but one edit away from SQL injection. Use tagged `$queryRaw`.
- **Check:** `grep -rn "queryRawUnsafe\|executeRawUnsafe" backend/src` → nothing.

#### REPO-01 · `TEST_CREDENTIALS.md` committed (admin/admin123)
- **Status:** 🔴 Open · **Found:** 2026-11-24
- **Fix:** Ensure that account doesn't exist on staging/prod; remove the file.
- **Check:** `git ls-files TEST_CREDENTIALS.md` → nothing.

### P3: Maintainability

#### REPO-02 · God files
- **Status:** 🔴 Open · **Found:** 2026-11-24
- **Where (lines at time of finding):** `frontend/src/pages/WoodEstimator.jsx` (1455), `mobile/src/ceo-tasks/CeoTaskManager.js` (1320), `backend/src/orders/orders.service.ts` (1303), `frontend/src/components/OrderItemEstimateModal.jsx` (1133), `ExpenseAnalytics.jsx` (973), `OrderDetails.jsx` (904), `ledger.service.ts` (715)
- **Check:** `git ls-files '*.ts' '*.js' '*.jsx' | grep -v node_modules | xargs wc -l | sort -rn | head` → target: nothing over ~600 lines.

#### BE-07 · Loose typing in backend
- **Status:** 🔴 Open · **Found:** 2026-11-24 · **Baseline:** ~102 occurrences
- **Fix:** Tighten DTOs (e.g. `status` as an enum in `CreateOrderDto` instead of upper-casing strings in the service).
- **Check:** `grep -rn ": any\|as any" backend/src | wc -l` → trending down from 102.

#### WEB-01 · Frontend is untyped JS
- **Status:** 🔴 Open · **Found:** 2026-11-24
- **Fix:** Gradual TS migration starting with `api.js` and `utils/`.
- **Check:** `ls frontend/tsconfig.json` exists and `src/api.ts` exists.

### P4: Cleanup

| ID | Item | Status | Check |
| :--- | :--- | :--- | :--- |
| BE-08 | Remove no-op `onModuleInit` with commented-out migration in `orders.service.ts` | 🔴 Open | `grep -n "onModuleInit" backend/src/orders/orders.service.ts` → nothing |
| BE-09 | Replace `console.log/error` in services with Nest `Logger` (baseline 11) | 🔴 Open | `grep -rn "console\." backend/src \| wc -l` → 0 |
| BE-10 | Remove unused deps `mongoose`, `minio`, `@types/minio` | 🔴 Open | `grep -n "mongoose\|minio" backend/package.json` → nothing |
| WEB-02 | Deduplicate `frontend/e2e/contacts.spec.js` vs `.ts` | 🔴 Open | `ls frontend/e2e/contacts.spec.js` → missing |
| REPO-03 | Tidy repo root: move loose docs to `docs/`, remove stray `test-transfer.js` | 🔴 Open | `ls *.md` at root → only README/CHANGELOG |
| REPO-04 | Pin Filebrowser image (not `:latest`) in `deploy/LOCAL_SERVER_TODO.md` | 🔴 Open | `grep -n "filebrowser:latest" deploy/` → nothing |
| REPO-05 | Replace absolute `file:///home/vishwa/...` link in `deploy/LOCAL_SERVER.md` | 🔴 Open | `grep -rn "file:///" deploy/` → nothing |

---

## Review #2: Android app `mobile/` (2026-11-25)

**What the app is:** Standalone offline Expo app (Expo SDK 57, RN 0.86, React 19), "Zenkar Wood Estimator" (`in.zenkar.woodestimator`). Two features: wood estimator and CEO task manager. All data lives in AsyncStorage on the device.

**What's right (keep these):** current SDK; sensible EAS profiles (`preview` → APK, `production` → AAB); no committed `android/`/`ios/` (CNG), keystores gitignored; proper adaptive + monochrome icons; offline-first with safe fallbacks; versioned estimation engine (`ESTIMATION_ENGINE_VERSION`); WhatsApp-formatted share.

#### MOB-01 · App never talks to the backend
- **Status:** 🟡 In progress 2026-11-25 (`git log --grep=MOB-01`). Done: login (secure-store session, restored offline, 401 → signed out with "session expired"), API client (`mobile/src/lib/api.ts`: timeouts, server error messages, offline vs server-down via `GET /api/health`), React Query with a persisted 7-day cache and NetInfo-driven online state, sign out (clears cached data). API base: staging by default; production builds use `order.zenkar.in` (eas.json). Still to do: the Orders/Expenses/Labour data screens; `orderdemo` default removed from the old estimator storage. **Note:** the staging/prod servers run the backend from before this work (no `filter`, `Idempotency-Key`, `/health`) until the next backend deploy; the app tolerates a missing `/health`. · **Found:** 2026-11-25
- **Problem:** No `fetch`/network calls anywhere. Estimates, wood prices and tasks exist only on one phone; lost if the phone is reset; never reach the order book. An unused API URL setting in `mobile/src/utils/storage.js:~113` defaults to **`https://orderdemo.zenkar.in/api`** (demo, not prod).
- **Check:** `grep -rn "fetch(" mobile/src mobile/App.js` → non-empty once sync exists; `grep -rn "orderdemo" mobile/` → nothing.

#### MOB-02 · Estimation engine copy-pasted between web and mobile
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=MOB-02`). One engine in `packages/shared/src/estimationEngine.js` (moved with history); `frontend/src/utils/estimationEngine.js` and `mobile/src/utils/estimationEngine.js` are one-line re-exports. Wiring: Vite alias + `server.fs.allow`; Metro `watchFolders` + tsconfig `paths`; frontend Dockerfile copies `packages/` (production image built and checked locally). `formatINR` shared too. See `packages/shared/README.md`. · **Found:** 2026-11-25
- **Where:** `mobile/src/utils/estimationEngine.js` and `frontend/src/utils/estimationEngine.js` (byte-identical, 291 lines each)
- **Problem:** A fix in one copy makes web and mobile quotes disagree on price.
- **Fix:** Extract to a shared package (e.g. `packages/estimation-engine`) used by both.
- **Check:** `ls mobile/src/utils/estimationEngine.js frontend/src/utils/estimationEngine.js` → at most one exists (others import the shared one).

#### MOB-03 · Wood prices hardcoded per device
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=MOB-03`): order estimates price with `GET /wood-types` (cached for offline); the standalone Wood Estimator loads the server prices too and keeps the phone copy only as an offline fallback; editing prices on the phone is replaced by a note pointing to the web. Its own saved estimates are still phone-only · **Found:** 2026-11-25 · *(depends on MOB-01)*
- **Where:** `DEFAULT_WOOD_TYPES` in `mobile/src/utils/storage.js`
- **Problem:** Price changes must be made by hand on each phone; they diverge from backend `wood-types`.
- **Check:** Prices are fetched from the backend `/wood-types` endpoint; the hardcoded list is only an offline fallback.

#### MOB-04 · `expo-doctor` failures (3 checks)
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=MOB-04`). `splash` key removed, `expo-font` installed, `expo` 57.0.34; also pinned SDK-compatible `react-dom` 19.2.3, `react-native-worklets` 0.10.1, `react-native-reanimated` 4.5.1 (npm had pulled newer optional peers → ERESOLVE), `typescript` ~6.0.3, `@types/react` ~19.2.4. `npx expo-doctor`: 21/21. · **Found:** 2026-11-25
- **Problems:**
  - `splash` key in `app.json` is invalid for SDK 57 → splash config ignored (use the `expo-splash-screen` config plugin).
  - **Missing `expo-font`** peer dep of `@expo/vector-icons` → *may crash in the real APK outside Expo Go*.
  - `expo` 57.0.27, expected ~57.0.34.
- **Check:** `cd mobile && npx expo-doctor` → all checks pass.

#### MOB-05 · No navigation library; oversized screen files
- **Status:** 🟡 In progress 2026-11-25 (`git log --grep=MOB-05`). Expo Router in `src/app/` with bottom tabs Orders · Expenses · Labour · More (module screens are placeholders) and the Wood Estimator under More → `/estimator`. `App.js` → `src/features/estimator/EstimatorScreen.js` (unchanged JS). Still to do: split the estimator's state out of the 400-line screen when it's reworked. · **Found:** 2026-11-25
- **Where:** `mobile/App.js` (425 lines, 13 `useState`), manual tab switching via `BottomNavBar`; `CeoTaskManager.js` (1320 lines)
- **Fix:** Adopt Expo Router (as `AGENTS.md` intends); move estimator state into a hook/context.
- **Check:** `ls mobile/src/app/_layout.*` exists.

#### MOB-06 · `mobile/AGENTS.md` doesn't match reality
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=MOB-06`). The project now uses Expo Router + TypeScript as AGENTS.md says; AGENTS.md gained a project section (scope, legacy JS, API rules, typed-routes and npm peer gotchas) and no longer tells agents to run `expo lint` (not set up). · **Found:** 2026-11-25
- **Problem:** Says Expo Router, TypeScript, `tsc`, `expo lint`. The app is plain JS with no router, no tsconfig and no lint config. Misleads agents and developers.
- **Fix:** Either migrate (MOB-05, TS) or update AGENTS.md to describe the current setup.
- **Check:** Claims in `mobile/AGENTS.md` match the code (`ls mobile/tsconfig.json`, `mobile/src/app/`).

#### MOB-07 · Release versioning not configured
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=MOB-07`). `eas.json`: `cli.appVersionSource: remote` + `autoIncrement` on production. App is now **Zenkar** (`in.zenkar.app`, scheme `zenkar`). Keystore: EAS-managed on the first `eas build` (no EAS project linked yet; `eas init` will add `extra.eas.projectId`). · **Found:** 2026-11-25
- **Problem:** No `android.versionCode` / `autoIncrement` in `eas.json`; `app.json` version stuck at 1.0.0. Updates may not install over old APKs or upload to Play. Keystore management undocumented.
- **Fix:** `"cli": {"appVersionSource": "remote"}` + `"autoIncrement": true` on the production profile; document keystore (EAS-managed?).
- **Check:** `grep -n "autoIncrement\|versionCode" mobile/eas.json mobile/app.json` → non-empty.

#### MOB-08 · Zero tests in mobile
- **Status:** 🟡 Partly fixed 2026-11-25 (`git log --grep=MOB-08`). 9 golden tests in `packages/shared/test/` (run by the frontend's Vitest) pin the engine's quotes, recorded *before* the move, across custom blocks, carvings, door frames (5x3/6x4/custom, border, arch, excluded bottom piece, Halasu→Kindal bottom pricing, inventory overflow). Still to do: app-side component tests. · **Found:** 2026-11-25
- **Problem:** The estimation engine is pure money-calculating functions, the easiest and highest-value thing to unit-test. No tests in either copy.
- **Check:** `find mobile frontend/src -name "estimationEngine*.test.*"` → non-empty (or tests in the shared package from MOB-02).

#### MOB-09 · CEO task manager bundled into the shop-floor estimator app
- **Status:** ✅ Fixed 2026-11-25 (`git log --grep=MOB-09`). Moved to its own Expo project `ceo-tasks/` ("Zenkar Tasks", `in.zenkar.tasks`; expo-doctor 21/21, bundles for Android). `mobile/` is now the Wood Estimator only (tasks tab and `BottomNavBar` removed). No phone data to migrate (owner confirmed the app wasn't installed on a phone). · **Found:** 2026-11-25
- **Problem:** A personal task tool ships to anyone given the APK; no login protects it.
- **Fix options:** Separate app, or put it behind auth once MOB-01 exists.
- **Check:** `mobile/src/ceo-tasks/` is gone from this app, or gated behind login.

---

## Review #3: Orders UI/UX, web (2026-11-25)

**Decision taken in this review:** The final product is the **"Zenkar" Android app** (Orders, Expenses, Labour first). The web app goes into maintenance mode. Each item is tagged:
- **[API]**: backend change, needed by the Android app → fix during backend readiness.
- **[Web-maint]**: wrong data or hygiene on web → fix only if cheap/important.
- **[App brief]**: not fixed on web; becomes a requirement for the Android Orders screens.

**What's right (carry into the app):** mobile cards vs desktop table, URL-persisted filters/search, debounced search, back button closes modals (hash/query-driven), inline "+ Create" customer/product, estimate badges & attach-estimate CTA, print + WhatsApp share, three status badges on details.

| ID | Tag | Item | Where | Status | Check |
| :--- | :--- | :--- | :--- | :--- | :--- |
| ORD-01 | [API] | Filter chips filter only the loaded page (client-side after fetching 20). "Ready" can show empty while ready orders exist on later pages. Add a server-side `filter` param. | `frontend/src/pages/OrdersList.jsx` (`filteredOrders`), `backend/src/orders` `findAll` | ✅ Fixed 2026-11-25 (`git log --grep=ORD-01`): `GET /orders?filter=` (rules in `backend/src/orders/order-filters.ts`, identical to the old client rule, verified on 45 seeded orders over 3 pages) + `meta.counts` per chip. Web sends `filter`, shows counts, keeps the client filter as fallback | `GET /api/orders?filter=Ready` returns only READY orders across all pages |
| ORD-02 | [Web-maint] | "Due Date" column renders `orderDate` | `OrdersList.jsx` desktop table, last `<td>` | ✅ Fixed 2026-11-25 (`git log --grep=ORD-02`) | `grep -n "order.orderDate" frontend/src/pages/OrdersList.jsx` → nothing under the Due Date column |
| ORD-03 | [API] | Double-tap Save creates duplicate orders: no in-flight guard on Save/FAB, no server idempotency | `OrderForm.jsx` `saveOrder`; `POST /orders` | ✅ Fixed 2026-11-25 (`git log --grep=ORD-03`): `POST /orders` honours an `Idempotency-Key` header (new nullable unique column `orders.idempotency_key`, additive migration `20261125120000_add_order_idempotency_key`, applied by the normal `deploy_remote.sh` step). Verified on the real DB: 5 simultaneous identical requests → 1 order, 1 set of ledger entries. Requests without a key behave as before. Web OrderForm/QuickSale send one key per form; OrderForm Save/FAB disabled while saving. **App brief:** the Android app must send one key per create action and reuse it on retries. Note: a rejected same-instant duplicate consumes an id, so order numbers can have gaps in that rare case | `POST /orders` accepts an idempotency key; repeat returns the same order |
| ORD-04 | [API] | Status changes from the list via inline `<select>` per row; one mis-tap changes status; CLOSED writes off the balance behind just `window.confirm`; mutation has no error/success toast | `OrdersList.jsx` `StatusSelect` | 🔴 Open. A derived `allowedStatusChanges` was added then **reverted 2026-11-25 at the owner's request** (commit 17a1d68): statuses stay as they were | Server enforces allowed status transitions; no inline status select in list UIs |
| ORD-05 | [API] | Search not URL-encoded (`&search=${...}`), breaks on `&`, `#`, `+` | `OrdersList.jsx` `queryFn` | ✅ Fixed 2026-11-25 (`git log --grep=ORD-05`): `api.get('/orders', { params })` | `grep -n 'search=\${' frontend/src/pages/OrdersList.jsx` → nothing |
| ORD-06 | [API] | Two overlapping status systems (order `status` DELIVERED vs `deliveryStatus` FULLY_DELIVERED); "Delivered" filter merges both | `OrdersList.jsx`, Prisma `Order` | 🔴 Open. A derived 8-stage `stage` field was added then **reverted 2026-11-25 at the owner's request** (commit 17a1d68): keep the existing status + delivery status as they are | API exposes one derived `stage` field used by clients |
| ORD-07 | [App brief] | After save, user lands on the list, not the order; unused `createdOrderId` "New → Edit" logic | `OrderForm.jsx` | ✅ Done in the app 2026-11-25: New order and Quick Sale open the saved order (web unchanged) | App: save navigates to the order details |
| ORD-08 | [App brief] | No unsaved-changes protection; estimator round-trip relies on `location.state`; a refresh loses the form | `OrderForm.jsx` | ✅ Done in the app 2026-11-25: New order auto-saves a draft (incl. its Idempotency-Key) and offers it back with Discard (web unchanged) | App: drafts auto-saved and restored |
| ORD-09 | [App brief] | `toLocaleString()` without `'en-IN'`; Balance red even at ₹0 | `OrdersList.jsx`, `OrderDetails.jsx`, `OrderItemsTable.jsx` | 🔴 Open | Shared `formatINR()` used everywhere |
| ORD-10 | [App brief] | No chip counts, sorting, date-range filter, order date on mobile cards, or outstanding-balance summary | `OrdersList.jsx` | 🔴 Open | App list has counts, sort, date range, outstanding total |
| ORD-11 | [App brief] | Mixed feedback: `alert()` for missing phone in WhatsApp share, `window.confirm`, toasts | `OrderDetails.jsx` `handleWhatsAppShare` | 🔴 Open | App uses toasts + confirm sheets only |
| ORD-12 | [Web-maint] | Duplicate `formatEstimateBadge` (L~100) and string-matching `isEligibleForEstimate` (`includes('door')`) vs `utils/productEstimateHelpers.js` | `OrderDetails.jsx` | 🔴 Open | `grep -n "const formatEstimateBadge" frontend/src/pages/OrderDetails.jsx` → nothing |
| ORD-13 | [Web-maint] | Leftover dev chatter comments ("The tool call before this one SUCCEEDED…") and `console.log("Printing...")` | `OrderDetails.jsx` ~L25–29, ~L143 | 🔴 Open | `grep -n "tool call\|Printing\.\.\." frontend/src/pages/OrderDetails.jsx` → nothing |
| ORD-15 | [API] | Closing an order from the list never wrote off the balance: `update()` compared `status === 'closed'` but the list sends `'CLOSED'`, although the confirm dialog promises the write-off | `backend/src/orders/orders.service.ts` `update()` | ✅ Fixed 2026-11-25 (`git log --grep=ORD-15`). Case-insensitive check | unit test `writes off the remaining balance as discount when status is CLOSED` |
| ORD-16 | [API] | An order can never reach delivery status **Ready**: in `calculateDeliveryStatusLogic` the "any item Ready/In production → In production" check returns before the "all items Ready → Ready" check (dead code), so the Ready chip only counts orders set directly in the DB | `backend/src/orders/orders.service.ts` | 🔴 Open. A fix was committed with the stage system and **reverted together with it** (17a1d68); can be re-applied on its own if wanted | unit test: all items Ready → `READY` |
| ORD-17 | [Web-maint] | The order form's Status dropdown offers "In Production" and "Ready", which aren't order statuses (they're item/delivery statuses). The backend maps them to `undefined`, so choosing them is silently ignored | `frontend/src/pages/OrderForm.jsx` status `<select>` | 🔴 Open (found 2026-11-25 during the Orders inventory). App: offer only real order statuses | form offers only Enquired/Confirmed/Delivered/Closed/Cancelled |
| ORD-18 | [API] | **Payment status is never updated.** `orders.payment_status` is set to UNPAID on create and nothing recalculates it (`calculatePaymentStatusLogic` is only referenced from commented-out code). On production (2026-11-25) all 1,264 orders are UNPAID, including 1,188 with payments; the web's details page shows that badge | `backend/src/orders/orders.service.ts` | ✅ Fixed 2026-11-25 with the owner's OK (`git log --grep=ORD-18`): `calculateOrderTotals` derives `paymentStatus` from the amounts on every order it serves (list, details, update), balance-based, so the web badge is right once deployed. The stored column is still stale but nothing reads it (could be dropped or backfilled later). The **app** derives the badge from the amounts instead (`derivePaymentStatus` in `mobile/src/features/orders/status.ts`: nothing owed → Paid, something paid → Part Paid). Suggested fix: compute `paymentStatus` in `calculateOrderTotals` (balance-based, so a written-off Closed order reads Paid), or recalc on every payment/discount/total change plus a one-off backfill | prod query: no order with payments ≥ total still UNPAID |
| ORD-19 | [Web-maint] | Quick Sale saves the wrong day between 00:00 and 05:30 IST: it sends `orderDate: new Date().toISOString()` (UTC "now"), and the `date` column keeps the UTC day, i.e. yesterday. The app had the same bug (and New order saved every chosen date a day early by sending local midnight); fixed in the app 2026-11-25 (`8ee0cb6`, `mobile/src/lib/dates.ts`) | `frontend/src/pages/QuickSale.jsx` ~L213 | 🔴 Open on web | a quick sale at 01:00 IST shows today's date |
| ORD-20 | [Web-maint] + [API] | **Every web order edit resets item statuses.** `PATCH /orders/:id` with `items` deletes and recreates all lines as CONFIRMED, and the web form always sends `items`, so changing just a date or note on a delivered order makes it look undelivered (delivery badge back to Queue). Stock deducted on delivery is not restored or re-deducted either. Production 2026-11-25: 450 of 2,020 items are DELIVERED | `frontend/src/pages/OrderForm.jsx` save; `orders.service.ts` `update()` | ✅ Fixed 2026-12-10 (not yet deployed): `update()` → `syncItems()` updates lines in place by `id` (status, photos, estimate links kept), adds lines without an id, removes lines left out. A delivered line or one with photos can't be removed (400 with the item name); changing a delivered line's quantity or product moves stock by the difference. `OrderItemDto` accepts `id` (the global `whitelist` used to strip it, although the web already sent it). The app now sends ids and its 'Change items on a delivered order?' warning is gone. New lines added in the same save that marks the order Delivered are delivered too. Tested against a copy of production. **Deploy the backend before (or with) the app update**: an older app saves without ids and gets the 400 on orders with delivered items | edit a delivered order's notes on the web → items stay Delivered |
| ORD-21 | [API] | 845 of 1,349 production payments have no `account_id` (older entries); the ledger books them to Cash. The web's Manage Payments refuses to save until an account is picked for each, inviting a wrong guess | `payments.account_id` | 🟡 App preselects Cash for them (matches the ledger, so saving changes nothing). Backfill `account_id` = Cash for those rows to make it explicit | `select count(*) from payments where account_id is null` → 0 |
| ORD-22 | [Web-maint] | **Furniture products never get an estimate on the web.** `isEstimateCategoryOrProduct(product)` reads the product's *name* before its category (`item.name \|\| item.category?.name`), so "Dining table", "Cot", "Sofa" (category Furniture, 31 products on production) don't qualify; only names containing "door" do. The order form's "Attach Estimate" and auto-open, and the product search's "Estimate Required" tag, follow it | `packages/shared/src/estimateHelpers.js` `isEstimateCategoryOrProduct`, used by `OrderForm.jsx`, `OrderItemsTable.jsx`, `Autocomplete.jsx` | 🟡 The app uses the new `takesEstimate()` (category first). Web: switch those callers to `takesEstimate` (not done yet: those files have uncommitted owner changes) | adding "Dining table" on the web order form offers an estimate |
| EST-01 | [Web-maint] + [API] | **Estimates wiped to blank.** The web Wood Estimator only filled in a saved estimate after `/wood-types` returned; when that request was slow or failed (frequent during the Dec 2026 server stalls) it showed a blank form, and **Attach to Product / Apply to Order saved the blank over the real estimate** (₹2,400 = default fitting labour + margin, empty blocks). Production: Dining Chair (#45) was wiped this way between 5 and 10 Dec; Simple Double cot (#132) never got its estimate stored. Neither is in any backup (4 Nov, deploy backups to 29 Nov, 5 Dec pre-update, hourly from 10 Dec): **re-enter both**. Reproduced in Chrome against a production copy | `WoodEstimator.jsx`, `ProductEstimateModal.jsx`, `OrderItemEstimateModal.jsx`, `ProductForm.jsx`; `products.service.ts` `updateEstimate`/`update`, `orders.service.ts` `attachItemEstimate` | ✅ Fixed 2026-12-11 (not yet deployed): the estimator shows the saved estimate immediately, keeps its wood, and **disables saving until wood prices load** (red bar + Try again on failure; note when the estimate's wood is no longer in the price list); the pop-ups don't save before prices load; the product edit form sends the estimate only when changed there; the server refuses (409) to replace an estimate that has measurements with one that has none unless the client confirms (`replaceFilledEstimate`, web asks first). The app was already safe (waits for wood prices). Tests: `estimate-guard.spec.ts`; Chrome re-run: failed / slow wood prices no longer change anything | wood prices blocked → estimator shows the saved dimensions and Attach is disabled |
| EST-02 | [API] + [Web-maint] + [App] | **Estimate loose ends.** (a) Lines/products without an estimate stored a JSON `null` instead of SQL NULL (Prisma writes JSON null for `null` in a Json column): 362 order lines + 1 product in production, making "has an estimate" queries wrong. (b) Web OrderForm: picking a different product on a line kept the old line's estimate. (c) Nothing showed when a line's price no longer matched its estimate's quote (3 lines in production) | `orders.service.ts`, `products.service.ts`, `OrderForm.jsx` `handleProductSelect`, app `orders/[id].tsx` | ✅ Fixed 2026-12-11 (not yet deployed): server writes `Prisma.DbNull`; one-off `deploy/one-off/20261211_est02_json_null_estimates.sql` clears the old ones (tested on a production copy: 362 + 1 cleared, 31 line + 3 product estimates untouched); a new product brings only its own estimate; the app shows "Estimate quoted ₹X · line price ₹Y" under the estimate when they differ. Note: the estimator's return link already survives a refresh (browser history state), no change needed | count of `jsonb_typeof(estimate_data)='null'` = 0 after deploy |
| ORD-14 | [App brief] | Mobile list cards are clickable `<div>`s (not keyboard accessible, no focus state) | `OrdersList.jsx` mobile view | 🔴 Open | App rows are proper pressables with accessibility labels |

#### MOB-10 · Write contacts to the phone's contact book when a customer is created
- **Status:** 🔴 Open · **Found:** 2026-11-25 · **Tag:** [App brief] · *(replaces server-side Google sync, BE-13)*
- **What:** When a customer is created in the app, save them to the phone's contacts (the same approach WhatsApp, Truecaller and dialer apps take).
- **Requirements:**
  - Use `expo-contacts`. Verify the SDK 57 API in the versioned Expo docs first (per `mobile/AGENTS.md`). Ask for the contacts permission at the moment it's needed, with an explanation.
  - **Duplicate check:** look up the formatted phone number in the contact book before writing (same matching rule as the backend).
  - **Account matters:** the contact must land in the phone's **Google account** so Android's own sync uploads it to Google Contacts. A device-only account never reaches the cloud. Safe default: open the native "add contact" form pre-filled (it saves to the default account and the user sees it). Only switch to a silent write after confirming which account it targets.
  - Creating the customer must never fail or block because of the contact write (permission denied, or contact already present).
- **Check:** On a test phone, creating a customer adds them once to the Google-account contacts and they appear in contacts.google.com after sync; creating the same phone number again adds no duplicate.

#### MOB-11 · App: attach / run an estimate for an order line
- **Status:** ✅ Done 2026-11-25 (`git log --grep=MOB-11`): Estimate screen (`mobile/src/app/estimate.tsx`) with Smart Door Frame and Generic templates, server wood prices, saved estimates as starting points, quote + notes, remove. On New order / Edit order lines (saved with the order) and Order details items (`PATCH /orders/items/:id/estimate`: price = quote, total + ledger follow). Offered on Doors & Frames / Furniture lines (`takesEstimate`, ORD-22); not in Quick Sale (the web has none) · **Found:** 2026-11-25 (deferred from the first Orders release)
- **What:** The web opens the wood estimator when a Doors & Frames / Furniture product is added, and from an item's "Attach Estimate". The app copies a product's *saved* estimate onto the line (price = quote) and shows estimate badges, but can't yet run the estimator for a line or attach one from order details (`PATCH /orders/items/:itemId/estimate`). The app's estimator (`src/features/estimator/`) is legacy JS with its own state; give it an "attach to line" mode returning `estimateData` + quote.

#### MOB-12 · App: create a new product from the order form
- **Status:** 🔴 Open · **Found:** 2026-11-25 (deferred)
- **What:** The web's product picker has "+ Create" (product form with category). The app's picker only searches existing products and says new products are added on the web for now. Build a product form (name, category, default price; photos later).

#### MOB-13 · App: edit an existing order
- **Status:** ✅ Done 2026-11-25 (`git log --grep=MOB-13`): Edit order (customer, items with notes, dates, internal notes; items sent only when changed, see ORD-20) and a separate payments editor (the web's Manage Payments, `PATCH /orders/:id/payments`). Per-item status hidden in the app for now (`SHOW_ITEM_STATUS` in `mobile/src/app/orders/[id].tsx`) · **Found:** 2026-11-25 (deferred)
- **What:** The web has Edit Order (customer, dates, items, notes). The app's order details cover status, item status, payments, discount and sharing, but not editing lines/dates/customer. Reuse the New order form with `PATCH /orders/:id`.
