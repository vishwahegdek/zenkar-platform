# Orders module: inventory of the web app (for the Android app)

Written 2026-11-25 for Step 4 of `docs/ANDROID_ROADMAP.md`. Lists everything users can see and do in the web's Orders screens today, so the Zenkar app keeps all of it ("familiar but finer"). Quirks the app should **not** copy are marked ⚠️.

Web sources: `frontend/src/pages/OrdersList.jsx`, `OrderDetails.jsx`, `OrderForm.jsx`, `QuickSale.jsx`, `ProductionPage.jsx`, `components/OrderItemsTable.jsx`, `OrderItemEstimateModal.jsx`, `PaymentMethodSelector.jsx`.

## Status vocabulary (keep exactly)
Order statuses stay as they are (owner's decision, 2026-11-25): three badges.

| Badge | Values (label shown) | Colour |
| :--- | :--- | :--- |
| Order status | Enquired · Confirmed · Delivered · Closed · Cancelled | orange · blue · green · gray · red |
| Delivery status (from items) | Queue · In Prod · Ready · Part. Del · Delivered | gray · purple · yellow · cyan · green |
| Payment status | Unpaid · Part Paid · Paid | red · orange · green |
| Item status (per line) | Confirmed · In Production · Ready · Delivered | gray · blue · yellow · green |

Rules users rely on:
- Delivery status is **calculated** from the item statuses: all delivered → Delivered; some delivered → Part. Del; any in production/ready → In Prod; otherwise Queue. ⚠️ "Ready" is currently unreachable (ORD-16, open).
- Setting the order to **Delivered or Closed** marks all items Delivered and deducts stock.
- **Closing** an order writes off the remaining balance as a discount (confirm first).
- Un-delivering an item on a Delivered/Closed order moves the order back to Confirmed.
- **QS** badge = quick sale.

## 1. Orders list (`/orders`)
- **Tabs:** Active Orders | Order History (history = Closed + Cancelled).
- **Chips:** Active: All, Enquired, Confirmed, Production, Ready, Delivered. History: All, Closed, Cancelled. With counts (server-side since ORD-01).
- **Search** by customer name (debounced).
- **Row/card:** Order No (`#id`) + QS badge · customer name + address · order status (dropdown) + delivery badge · Amount · **Balance** (red if > 0) · Due Date.
- **Paging:** "Load More Results" (20 per page).
- **Actions:** tap → details; inline status change from the row (⚠️ one mis-tap changes status; the app should change status only from the details screen, with a confirm for Close/Cancel).
- Header buttons: **⚡ Quick** (Quick Sale) and **+ New** (order form).
- API: `GET /orders?view=&filter=&search=&page=&limit=` → `{ data, meta: { total, totalPages, counts } }`; `PATCH /orders/:id { status }`.

## 2. Order details (`/orders/:id`)
- **Header:** Order #, created date, the three badges.
- **Actions menu:** Record Payment · Print Estimate · Share on WhatsApp · Edit Order.
- **Internal notes** (yellow box) if any.
- **Customer:** name, address, phone. **Edit** (customer form).
- **Dates:** Order Date, Due Date.
- **Payments:** list (date, note, amount) + Total Paid. **Add** (Amount, Date, **Account** required, Note). **Edit** (edit/remove all payments at once).
- **Items table:** product name, description, Qty, Price, Total. For door/frame/furniture items: **Attach Estimate**, or the amber **Estimate Attached** badge (opens the estimator) plus estimate notes.
- **Totals:** Total, Paid, **Discount** (tap to add/edit), **Balance Due** (red).
- WhatsApp: opens `wa.me/91<phone>` with an "*ESTIMATE* #id … Items … Total" text. ⚠️ Uses `alert()` if the customer has no phone; the app should show a message instead.
- Print: estimate/bill layout (`BillView`). App: share as PDF (expo-print) instead.
- API: `GET /orders/:id`; `POST /orders/:id/payments`; `PUT /orders/:id/payments` (sync); `PATCH /orders/:id { discount }`; `PATCH /orders/items/:itemId/estimate`.

## 3. New / edit order (`/orders/new`, `/orders/:id/edit`)
- **Customer:** search existing (Smart Selector over customers + contacts) or **+ Create**; edit the selected customer/contact.
- **Order Date** (default today), **Due Date**, **Status** (⚠️ the form also offers "In Production" and "Ready", which aren't order statuses, so the backend silently ignores them: ORD-17).
- **Items:** product picker (search, shows default price) or **+ Create product** (product form, sets a category); Qty, Price, line total; remove row; **+ Add Another Item**. Doors & Frames / Furniture products open the **estimate** step (wood estimator) and set the line price from the quote.
- **Advance** (new orders only) + **payment account** (required if advance > 0). **Balance Due** shown.
- **Internal Notes** ("Delivery instructions, special requests...").
- Validation: customer required; every named line must be a selected product.
- Save → back to the list (⚠️ the app should open the saved order instead; ORD-07).
- API: `POST /orders` (send `Idempotency-Key`), `PATCH /orders/:id`.

## 4. Quick Sale (`/quick-sale`)
For walk-in counter sales.
- **Customer:** defaults to **Walk-In**; or pick/create a named customer (name + phone).
- **Items:** same picker as the order form; product + quantity mandatory on every row.
- **Payment:** **Paid** (one payment, account required) → saved as **Closed**; **Due** (nothing paid) → saved as **Delivered**; **Custom** (split across several accounts, each with an amount).
- Internal notes. Button "Complete Sale (₹total)".
- After save → Order History.
- API: `POST /orders` with `isQuickSale: true` (send `Idempotency-Key`).

## 5. Production (`/production`, Operations menu)
Not an Orders screen on the web, but it's where **item statuses** change, which drives delivery status.
- Pick a category (default "Bee boxes"), optionally a product → list of open order items.
- Change each item's status: Confirmed → In Production → Ready → Delivered.
- API: `GET /orders/production/items?categoryId=&productId=`, `PATCH /orders/items/:itemId/status`.
- App: offer item status changes on the order details screen (per line), plus a Production view later.

## 6. Shared pieces
- **Payment accounts:** `GET /ledger/treasury-accounts` (Cash / bank), with per-user nicknames from `GET /users/me/settings`.
- **Money:** ₹ with Indian grouping (`formatINR` from `packages/shared`).
- **Estimates:** the engine is shared (`packages/shared/src/estimationEngine.js`); the app already has the Wood Estimator screen.

## App requirements carried over from reviews
From `docs/TECH_DEBT.md`: Idempotency-Key on create (ORD-03, live); server-side filters + counts (ORD-01, live); open the order after saving (ORD-07); draft auto-save (ORD-08); `formatINR` everywhere (ORD-09); chip counts, sort, date range, outstanding total (ORD-10); one feedback style, no `alert()` (ORD-11); accessible rows (ORD-14); order lines reference existing products (BE-11).
