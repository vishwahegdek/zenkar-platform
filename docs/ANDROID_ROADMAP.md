# "Zenkar" Android App: Roadmap (Orders · Expenses · Labour)

> **Status:** Approved 2026-11-25. Progress on individual fixes is tracked by ID in [TECH_DEBT.md](TECH_DEBT.md).

## Context
The goal is **the best Android app**. The web app was a stepping stone that produced a robust NestJS backend. Decision (2026-11-25):
- Build the final **"Zenkar"** Android app as a client of the existing backend, evolving the Expo project in `mobile/` (rename it from "Zenkar Wood Estimator").
- **Essential modules: Orders, Expenses, Labour.** Everything else (dashboards, ledger, balance sheet, purchases, production, etc.) comes later.
- The web app goes into **maintenance mode**: fix data-correctness bugs only, and keep it for desk work (ledger, reports, admin).
- **UI/UX:** best quality, not held back by the web app's laggy design, but **familiar** to existing users, so it doesn't feel like a strange place.

## Design principles: "familiar but finer"
**Keep (familiarity anchors, carried over from web):**
- Same vocabulary: module names, field labels, status names (Enquired / Confirmed / In Prod / Ready / Delivered / Closed / Cancelled), "QS" quick-sale badge, "Balance".
- Same color language: primary blue `#2563eb` (`frontend/src/index.css`), status colors from `OrdersList.jsx` `StatusSelect`/`StatusBadge`, amber for estimates, red for outstanding balance, green for paid. **Light theme by default** (the current mobile app is dark `#090d16`; make dark an option, not the default).
- Same information order on each screen: e.g. order card shows Order No → Customer/address → Amount/Balance; details page shows Customer → Dates & Status → Payments → Items → Totals.
- Same flows: create order → pick customer → add items → attach estimate → advance payment; Labour daily entry → settlements.

**Upgrade (where "finer" comes from):**
- Native navigation: bottom tabs (Orders · Expenses · Labour · More), stack screens, Android back gesture, bottom sheets instead of modals.
- Speed: cached data shows instantly (React Query + persisted cache), skeleton loaders, optimistic updates, pull-to-refresh, infinite scroll (no "Load more" button).
- Safety: confirm sheets for destructive/financial actions, Save disabled while sending, draft auto-save, offline queue for entries made with no signal.
- Polish: haptics on key actions, large touch targets, numeric keypad for amounts, `formatINR` with lakh grouping, filter chips with counts, swipe actions (e.g. record payment).
- Native powers: contacts picker for customers, camera for expense bills / work proofs, share PDF/WhatsApp via `expo-print` + share sheet.

## Step 1: Log reviews in `docs/TECH_DEBT.md`
Add **Review #3: Orders UI/UX (2026-11-25)** plus an Audit log row with ORD-01…14, each tagged **[API]**, **[App brief]** or **[Web-maint]**:
- [API] ORD-01 server-side `filter` on `GET /orders` (web filters only the loaded page client-side) · ORD-03 idempotency key on `POST /orders` · ORD-04/06 server-side status transition rules + one derived "stage" · ORD-05 encode search params
- [Web-maint] ORD-02 "Due Date" column renders `orderDate` · ORD-12/13 duplicated estimate helpers & leftover comments in `OrderDetails.jsx`
- [App brief] ORD-07…11, 14: go to the order after save, draft protection, `formatINR`, chip counts/sort/date range/outstanding total, consistent confirm/toast, accessible rows
- Also save a memory capturing the Android-first decision and the design principles above.

## Step 2: Backend readiness (blocks a trustworthy app)
- BE-01/02/03: ledger + customer writes inside transactions; fix test mocks (expenses and labour payouts also hit the ledger; audit those services the same way)
- BE-04: fail fast without `JWT_SECRET`; mobile session: refresh token or long-expiry token kept in `expo-secure-store`
- ORD-01/03/04 above; same server-side filtering/idempotency review for `expenses` and `labour` list/create endpoints
- `GET /api/health`; use the existing Swagger (`/api/docs`, `backend/src/main.ts`) to generate typed API client/types

## Step 3: App foundation (`mobile/`)
- MOB-04 (expo-doctor: `expo-font`, splash plugin, patch bump) · MOB-07 (EAS `autoIncrement`, remote version source) · rename app to "Zenkar", package id `in.zenkar.app` (see Decisions)
- MOB-05/06: Expo Router + TypeScript; keep `mobile/AGENTS.md` accurate
- MOB-02: shared workspace package (`packages/shared`): estimation engine, `formatINR`, status config (labels/colors), API types; used by web and mobile
- Design system: tokens (colors/typography/spacing) mirroring web, core components (StatusChip, MoneyText, ListRow, BottomSheet, AmountInput, EmptyState, Skeleton)
- Auth screen + API client + React Query with persistence + offline mutation queue
- MOB-01/03: wood prices & saved estimates from backend; local only as offline fallback

## Step 4: Modules (in order)
1. **Orders**: list (server filters + counts, search, infinite scroll) → details (status change sheet, payments, discount, WhatsApp/PDF) → create/edit (customer picker with contacts, product picker, native estimator integrated, advance payment). Quick Sale as a fast-path of order create.
   Web references: `OrdersList.jsx`, `OrderDetails.jsx`, `OrderForm.jsx`, `QuickSale.jsx`, `OrderItemEstimateModal.jsx`.
2. **Expenses**: book (list by date/category) → add/edit (camera bill photo, payment account) → manage categories. Analytics later.
   Web references: `ExpensesBook.jsx`, `ExpenseForm.jsx`, `ManageExpenses.jsx`.
3. **Labour**: daily entry (fast, offline-tolerant) → manage workers → settlements → report. Analytics later.
   Web references: `pages/Labour/LabourEntry.jsx`, `LabourManage.jsx`, `LabourSettlements.jsx`, `LabourReport.jsx`.
- Before each module: a short screen-by-screen inventory of the web version (fields, actions, rules) so nothing users rely on is lost, then app-specific mockups for approval.

## Decisions
- **CEO task manager is separate from Zenkar (MOB-09 resolved).** Move `mobile/src/ceo-tasks/` into its own Expo project (e.g. `ceo-tasks/` at the repo root, keeping its AsyncStorage keys so existing data survives) before restructuring `mobile/`. The Zenkar app ships without it.
- **Users at launch: owner + family. No RBAC before launch.** But don't paint ourselves into a corner: keep the user identity/role in the JWT payload and the `/users` model, route all API calls through the single API client, and avoid "owner-only" assumptions in screens. RBAC (Admin / Workshop / Sales / Accounts, as listed in `TODO_roadmap.md`) comes later as a gate in navigation and on backend guards.
- **Contacts are written on the phone, not synced by the server (2026-11-25).** When a customer is created, the app saves them to the phone's Google-account contacts and Android syncs them (MOB-10). The server-side Google Contacts sync and the `GOOGLE_SYNC_REQUIRED` / `skipGoogleSync` logic get removed (BE-13), which belongs in Step 2.
- **Order stages and status changes (2026-11-25).** The app shows one `stage` per order (8 stages: Enquiry, Confirmed, In production, Ready, Part delivered, Delivered, Closed, Cancelled), computed by the API. Status actions are limited to the API's `allowedStatusChanges` (guide now, server enforcement after launch). Closed is final; Cancelled can be reopened to Enquiry. New orders must send an `Idempotency-Key` (one per create action, reused on retry). Order lines must reference existing products (create via the product form, never by free-typed name). Use `GET /api/health` to tell "server down" from "offline".
- **Package id: new `in.zenkar.app`** (recommended). Zenkar is a different app from the estimator; with only family users, a fresh install is painless, and it frees `in.zenkar.woodestimator` for the CEO-tasks/estimator split if wanted.

## Verification
- Backend: `cd backend && npx jest` + e2e `orders*/expenses/labour.e2e-spec.ts`, with new tests for filters and idempotent create
- Mobile: `npx expo-doctor` clean; `npx tsc --noEmit`; EAS preview APK installs over previous build; per module, the same data/filters match the web app for the same account; offline entry syncs once back online
