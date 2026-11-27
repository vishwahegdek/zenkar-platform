# "Zenkar" Android App: Roadmap (Orders · Expenses · Labour)

> **Status:** Approved 2026-11-25. **⏸ Paused 2026-11-26** (owner's call, to integrate the eSSL K21 Pro fingerprint device). Resume from "Where we stopped" below. Progress on individual fixes is tracked by ID in [TECH_DEBT.md](TECH_DEBT.md).

## Where we stopped (2026-11-26)

### Built (all committed; see `git log -- mobile/`)
| Area | What the app does | Key commits |
| :--- | :--- | :--- |
| Foundation | Expo SDK 58 + Expo Router + TypeScript; login (secure-store, 7-day token); API client; React Query cache persisted on the phone; offline / server-down banner; light theme mirroring the web | `git log --grep=MOB-0` |
| Orders list | Active / History, chips with counts, search, outstanding total, infinite scroll, stacked **Quick** + **New** buttons | `9b3bec8` |
| Order details | Status changes (confirms for Close/Cancel/Delivered), payments list, Record payment, discount, call / WhatsApp share, **Edit payments** screen, **Edit order** (pencil). Per-item status **hidden** (`SHOW_ITEM_STATUS` in `mobile/src/app/orders/[id].tsx`) | `df7b6c3`, `5d49804` |
| New order / Quick Sale | Customer picker (instant list, contacts, create), items table (Product · Qty · Price · Total, red delete, per-item notes), dates, status, advance, same-day draft (cleared at midnight), duplicate-safe save. Quick Sale: Walk-In default, Paid / Due / Split | `aa8bd07`, `9e98819` |
| Estimates | Order lines in Doors & Frames / Furniture (by category, `takesEstimate`) get Attach / Configure Door Frame / badge. Estimate screen: **Door Frame** (the web's Detailed Estimate layout; adds a Carving Yes/No row) and **Generic** (wood pieces, carving areas, labour & consumables); server wood prices; start from a saved estimate; quote + notes; remove. Not in Quick Sale (the web has none) | `8a41a8c`, `af853e7` |
| Expenses | Book (Day / Week / Month / Custom, totals, category chips, search, per-day subtotals, paid-from account), New / Edit / Delete, payee picker, categories | `cd3dabc` |
| Release | Zenkar icon + splash; EAS project linked (owner `vishwahegdek`); profiles `preview` (APK → staging), `production` (AAB), **`production-apk`** (APK → production); over-the-air updates (expo-updates, `runtimeVersion: appVersion`); server chosen by update channel (`mobile/src/lib/config.ts`); login / cache / drafts kept per server | `c1359a8`, `6f5f270`, `af853e7` |

| Labour (L-1, 2026-11-27) | **Same layout and colours as the web's Labour Entry / Report** (owner's decision: the daily users know them by heart). Labour Entry: date ‹ ›, Name · Att. (½ / 1) · Cash, fingerprint in–out line, "from fingerprint", settled-day lock; **auto-save** (no Save button; per-row saved mark, cash saves 1 s after typing stops, retries when offline, saves on close); grouped **Sawmill** / **Factory floor · Present** / **Absent** (frozen while entering; pull down to regroup). Person report (current period or a past settlement, opening balance, Work / Paid / Balance, Close Report = carry forward, Record Payment from any account), Settlement History, Manage (name, wage, group). Fingerprint admin and Analytics stay on the web | `git log --grep=L-1` |

### Server state
- Backend + web at **`ecdb227`** on staging and production (2026-11-26). Nothing is waiting to deploy.
- Production APK (versionCode 3, channel `production` → order.zenkar.in) built 2026-11-26: https://expo.dev/accounts/vishwahegdek/projects/zenkar/builds/d10b6271-61a0-4a77-9c47-fbe3e7f37b8c

### Not yet checked on a real phone
Keyboard fix for sheets, items table + notes, Expenses, Edit order / Edit payments, Estimates (both templates), icon + splash, per-server sign-in. The first EAS build (2026-11-25) points to **staging** by mistake (channel issue, fixed in `6f5f270`); don't use it for real work.

### Next steps, in order
1. **Production APK** (built 2026-11-26, link above; rebuild with `cd mobile && npx eas-cli@latest build --platform android --profile production-apk`). Install over the old one, sign in, and check that the More tab shows **order.zenkar.in · production**. The owner uses it alongside the web for a few days (beta).
2. **Labour module:** inventory of the web's Labour screens (`frontend/src/pages/Labour/*`), then mockups for approval, then build. Must handle LAB-01 (settled-period skips). The **fingerprint device** work may change how daily labour entry works; design Labour after it.
3. **Before giving the app to family:** OPS-02 (production accepts `admin` / `admin123`), OPS-01 (servers sign logins with the public default JWT secret; changing it logs everyone out once).
4. **v1.0 to family:** production APK on each phone.

Sending a fix without a new APK (JavaScript-only changes): `npx eas-cli@latest update --channel production --environment production --platform android --message "…"` (`--platform android` is required: the project has no web build). A new APK is needed for native changes (new native packages, icon, Expo SDK upgrade); bump `version` in `app.json` then.

### Open decisions / deferred
- **Estimates:** creating or editing saved estimates and product (catalog) estimates in the app (web only for now); smart templates for other standard products (beds, dining sets…); generic estimator questions: one wood per estimate, consumables only as lump sums, fixed margin formula (15% wood + fitting + finishing). Is the added Carving Yes/No row on Door Frame OK?
- **Orders:** offline save queue; crash reporting; MOB-10 (write customers to the phone's contacts); MOB-12 (create a product from the order form); item statuses come back when wanted (`SHOW_ITEM_STATUS`).
- **Web bugs found while building the app (open):** ORD-16 (Ready unreachable), ORD-19 (Quick Sale date after midnight), ORD-20 (every web order edit resets item statuses), ORD-21 (845 payments without an account), ORD-22 (Furniture never gets an estimate on the web), EXP-02 (expense method always Cash).
- **Other:** upgrade `ceo-tasks/` to SDK 58?; point Uptime Kuma at `/api/health`.

### Resuming development
`cd mobile && npx expo start` (Expo Go on the phone, staging data). Before calling work done: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo export --platform android`. Project notes for whoever works on it: `mobile/AGENTS.md`.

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
- **Users at launch: owner + family. No RBAC before launch.** But don't paint ourselves into a corner: keep the user identity/role in the JWT payload and the `/users` model, route all API calls through the single API client, and avoid "owner-only" assumptions in screens. RBAC (Admin / Workshop / Sales / Accounts, as listed in `TODO_roadmap_old.md`) comes later as a gate in navigation and on backend guards.
- **Contacts are written on the phone, not synced by the server (2026-11-25).** When a customer is created, the app saves them to the phone's Google-account contacts and Android syncs them (MOB-10). The server-side Google Contacts sync and the `GOOGLE_SYNC_REQUIRED` / `skipGoogleSync` logic get removed (BE-13), which belongs in Step 2.
- **API contract for the app (2026-11-25).** New orders must send an `Idempotency-Key` header (one per create action, reused on retries). Order lines must reference existing products (create via the product form, never by free-typed name). Use `GET /api/health` to tell "server down" from "offline". Order statuses stay as they are today (order status + delivery status); a derived "stage" system was tried and reverted at the owner's request.
- **Expo SDK 58** for the Zenkar app (owner's decision, 2026-11-25). Stay on the current stable SDK; Expo Go from the Play Store only runs the latest.
- **Package id: new `in.zenkar.app`** (recommended). Zenkar is a different app from the estimator; with only family users, a fresh install is painless, and it frees `in.zenkar.woodestimator` for the CEO-tasks/estimator split if wanted.

## Verification
- Backend: `cd backend && npx jest` + e2e `orders*/expenses/labour.e2e-spec.ts`, with new tests for filters and idempotent create
- Mobile: `npx expo-doctor` clean; `npx tsc --noEmit`; EAS preview APK installs over previous build; per module, the same data/filters match the web app for the same account; offline entry syncs once back online
