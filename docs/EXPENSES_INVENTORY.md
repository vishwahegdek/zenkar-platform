# Expenses module: inventory of the web app (for the Android app)

Written 2026-11-25 for Step 4 of `docs/ANDROID_ROADMAP.md`. Lists everything users can see and do in the web's Expenses screens today, so the Zenkar app keeps all of it ("familiar but finer"). Quirks the app should **not** copy are marked ⚠️.

Web sources: `frontend/src/pages/ExpensesBook.jsx`, `ExpenseForm.jsx`, `ManageExpenses.jsx`, `ExpenseAnalytics.jsx`, `components/SmartSelector.jsx` (payee), `components/PaymentMethodSelector.jsx` (account).

Data shape (local copy, 2026-11-25): 680 expenses, up to 10 on a busy day; 17 categories (largest: House 128, Fuel 80, Wood 70, Others 67, Building and construction 61, Hardware 58); 79% have a description, 41% a payee; 104 payees. Some category names are bilingual (e.g. "Transport (ಬಾಡ್ಗೆ)") and some have trailing spaces ("Wood ").

## 1. Expenses book (`/expenses`)
- **Period modes:** Day (default) · Week (Mon–Sun) · Month · Custom (From/To dates). ‹ › arrows step the period (not in Custom).
- **Header strip:** period label + **Total** for the period (⚠️ shown as `₹1234.00` with no Indian grouping; app uses `formatINR`).
- **Search** (debounced): description or payee name.
- **Category chips:** All + every category (single-select).
- **List:** Day view is flat; Week/Month/Custom are grouped by date (newest first) with a date header per group (⚠️ no per-day subtotal).
- **Row:** payee name (⚠️ "Unknown Payee" when none, which is 59% of rows; app shows the description or category instead) · category pill · time of last edit · amount as `-₹…` · description in a grey box · **Edit** button.
- **Header buttons:** Analytics · Categories · **+ Add Expense**.
- **Empty state:** "No expenses found. Try changing the date range or filters."
- API: `GET /expenses?from=YYYY-MM-DD&to=YYYY-MM-DD&categoryId=&search=` → array (no paging; with category + recipient). `GET /expenses/categories`.

## 2. Add / edit expense (`/expenses/new`, `/expenses/:id/edit`)
Fields, in web order:
1. **Date** (required, default today)
2. **Amount** (required, ₹, decimals allowed)
3. **Recipient / Payee** (optional): type to search payees (`GET /recipients?query=`), then phone contacts if no payee matches (`GET /contacts?query=`), or keep a new typed name (the server creates the payee).
4. **Payment account** (required: toast "Please select a payment method / account."): same picker as orders (quick-access accounts + nicknames from settings; Cash default).
5. **Category** (required, dropdown)
6. **Description** (optional, multi-line)
- Buttons: Cancel · **Save Expense**. After save → back to the book.
- Edit preloads every field, including the account it was paid from (EXP-01).
- ⚠️ No delete in the web UI, although `DELETE /expenses/:id` exists (removes its ledger entries; refused if the books are closed for that period).
- API: `POST /expenses { amount, categoryId, date (ISO, UTC midnight of the day), description, recipientId, recipientName, contactId, paymentAccountId }` + optional `Idempotency-Key` header (EXP-04) · `GET /expenses/:id` (includes `paymentAccountId`) · `PATCH /expenses/:id` (same fields).

## 3. Categories (`/expenses/manage`)
- List of categories + **Add Category** (name; duplicate names refused with "Category with this name already exists").
- ⚠️ No rename or delete (API has neither).
- API: `GET/POST /expenses/categories`.

## 4. Analytics (`/expenses/analytics`): later
Summary vs previous period, trend, by category, top payees, largest expenses. Out of scope for the first app release (roadmap: "Analytics later"). ⚠️ "By payment method" is always 100% Cash (EXP-02).

## App plan (for approval)
- **Expenses tab = the book**, Day view by default, same period modes, swipe left/right or ‹ › to step days, total for the period always visible, per-day subtotals in Week/Month.
- **Add expense** as a full-screen form with the amount first (big numeric keypad field), category as tappable chips (most-used first) instead of a dropdown, account chips, payee picker sheet, description, date. Duplicate-safe save (Idempotency-Key) and a same-day draft like New order.
- **Edit** the same screen preloaded, plus **Delete** with a confirm (new vs web; can be dropped).
- **Categories** reachable from the book's menu: list + add.
- Not in the first release: analytics, bill photos (roadmap item; needs an upload endpoint for expenses).

## Built in the app (2026-11-25, mockups approved)
`mobile/src/app/(tabs)/expenses.tsx` (book), `app/expenses/new.tsx` (same-day draft, Idempotency-Key), `app/expenses/[id].tsx` (edit + delete), `app/expenses/categories.tsx`; helpers in `mobile/src/features/expenses/`. Needs the backend from `eec9afe`/`b56c43a` for the paid-from account on list rows, most-used category order and "Remove payee"; against an older server those degrade quietly (no account on rows, categories A–Z, payee kept).
