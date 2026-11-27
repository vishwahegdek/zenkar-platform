# Zenkar To-Do

Started fresh 2026-11-27. Focus: **Orders, Expenses, Labour**. The Android app is the main place we build; the web is kept for desk work.

**How this file works**
- Each module has **Now** (being worked on, at most 2–3 items), **Next** (agreed, waiting) and **Ideas** (not agreed yet).
- Each item says what the owner gets, plus one **Done when** line. IDs (`O-1`, `E-1`, `L-1`, `A-1`) go in commit messages, e.g. `feat(labour): … [L-1]`. They are short on purpose, so they are not confused with the bug IDs in TECH_DEBT (`ORD-01`, `EXP-01`, `LAB-01`).
- Finished items move to **Done** at the bottom, with the date.
- Technical problems and bugs live in [docs/TECH_DEBT.md](docs/TECH_DEBT.md), not here. Background: [docs/ANDROID_ROADMAP.md](docs/ANDROID_ROADMAP.md) (app state and design principles), [docs/BIOMETRIC_INTEGRATION.md](docs/BIOMETRIC_INTEGRATION.md) (fingerprint device).
- The old list is in [TODO_roadmap_old.md](TODO_roadmap_old.md) (outdated, reference only).

---

## 🧾 Orders: from enquiry to money collected

### Now
- [ ] **O-1 · Who owes me money**: one list of customers with unpaid balances, biggest first, with a WhatsApp reminder button.
  Done when: the total matches the books, and a reminder opens WhatsApp with the customer's balance filled in.

### Next
- [ ] **O-2 · What's due this week**: orders by delivery date; late ones in red.
  Done when: every open order with a delivery date appears under Today / This week / Late, and late orders are counted on the Orders tab.
- [ ] **O-3 · Quotation before confirming**: send a clean quote (PDF / WhatsApp) built from the order and its estimates; one tap turns it into a confirmed order when the customer agrees.
  Done when: a quote can be shared from an Enquired order, and "Confirm" changes it without retyping.
- [ ] **O-4 · Bill and receipt on WhatsApp**: a proper invoice for an order, and a receipt for each payment.
  Done when: both can be shared as PDF from the order screen, with the shop's name, the items, the payments and the balance.
- [ ] **O-7 · Orders for a date range**: filter the orders list by a from–to range (e.g. last month, or 1–15 Nov), together with the existing status chips and search.
  Done when: picking a range shows only orders in it; the counts and the outstanding total follow the range; quick picks for Today / This week / This month / Last month.
  To decide: order date or delivery date (or a switch for both).
- [ ] **O-8 · Production view**: a separate screen for the production person with what to make and where it goes, and **no money**: order items, quantities, per-item notes, estimate details (sizes, wood), delivery date, delivery address and contact, and status. No prices, totals, payments or balances.
  Done when: a production login sees only this view, and the server sends it no amounts at all. Hiding them on screen is not enough; needs A-2.
  To decide: can the production person change status (In Prod → Ready) or the delivery status?

### Ideas
- **O-5 · Photos on an order**: the customer's design reference, then the finished piece.
- **O-6 · Customer history**: past orders, total business, current dues.

---

## 💸 Expenses: where the money goes

### Now
- [ ] **E-1 · Snap the bill**: add a photo of the bill to an expense in a few seconds, and see it later.
  Done when: taking or picking a photo while adding or editing an expense works on the phone, and the photo opens from the expense.

### Next
- [ ] **E-2 · Supplier dues**: what I owe each timber or hardware supplier, and recording payments to them.
  Done when: each supplier shows bought, paid and due, and a payment lowers the due.
- [ ] **E-3 · Monthly picture**: spending by category, compared with last month.
  Done when: the month view shows each category's total and the change from last month.
- [ ] **E-6 · Expenses from bank SMS**: the app reads the phone's bank / UPI SMS ("debited ₹2,500 … to …"), sends each transaction to the server as **pending**, and the same user approves it as an expense (picks the category, adjusts the payee) or dismisses it. Nothing becomes an expense without approval.
  Done when: a new debit SMS shows up in an "To approve" list within a minute; approving creates a normal expense from the right account; the same SMS never creates two entries; personal / non-bank messages are never sent to the server.
  Notes: Android only, and it needs the SMS permission, which Google Play allows only for SMS apps. That's fine for our directly installed APK, but it rules out a Play Store listing with this feature. It needs a new APK (a native module, not an over-the-air update). Each bank's SMS format differs, so start with the banks we actually use.
  To decide: which banks / UPI apps; one phone or several (each user approves their own); should **credits** (money received) also come in, to match against order payments later?

### Ideas
- **E-4 · Regular expenses**: rent, electricity and salaries, reminded or filled in each month.
- **E-5 · Expense for an order**: mark wood or hardware bought for a specific order (needed for profit per order).

---

## 👷 Labour: attendance to payday

### Now
- [ ] **L-1 · Labour in the app**: daily attendance on the phone, filled in from the fingerprint device; I only fix the exceptions (one punch, absent, late).
  Done when: the Labour tab shows today's people with in/out times and full / half / absent, flags the exceptions, and a change saves as a manual entry. It must match the web's daily entry.
- [ ] **L-6 · Three labour sections**: every labourer belongs to one section: **Beeboxes**, **Woodworking** or **Sawmill**. Daily entry, payday and reports can be shown per section or all together, with section totals.
  Done when: each labourer has a section (set on the person, changeable), and the daily screen groups people by section with a count per section.
  To decide: can one person work in two sections (e.g. Sawmill in the morning)? Is the wage rate per person or per section?

### Next
- [ ] **L-7 · Who is working on what (Woodworking)**: assign a woodworking labourer to **an order** or to **a stock product** (from Products). The assignment carries on day after day until the work is done, or until I move them to something more urgent. Moving keeps the history.
  Done when: from an order (or a product) I can see who is on it now and who worked on it on which days; from a person I can see what they are on and what they did; moving someone takes one tap and starts from that day.
  To decide: assign to the whole order or to one item in it? On a day split between two jobs, count half and half? When a stock item is finished, record how many were made (towards stock counts later)?
  Feeds A-1 (labour cost per order) and O-8 (the production view can show who is on each order).
- [ ] **L-2 · Payday sheet**: for a week or month, days × rate − advances = amount to pay, per person; settle with one tap.
  Done when: the sheet matches the web's settlement for the same period, and settling records the payout.
- [ ] **L-3 · Advances and loans**: give an advance, see what each person owes, and recover it from wages.
  Done when: an advance shows on the person and is taken off at the next settlement.

### Ideas
- **L-4 · Wage slip on WhatsApp**: each worker sees their days and pay.
- **L-5 · Piece-rate / contract work**: carving or jobs paid per piece instead of per day.

---

## 🔗 Ties the three together

### Ideas
- **A-1 · Profit per order**: sale price − materials (E-5) − labour on that order (from L-7 assignments × wages). Shows which products and customers make money.
- **A-2 · Roles**: who can see money, who only enters attendance, and a **production** role that sees no amounts (needed for O-8).
- **A-3 · Daily summary message**: today's sales, collections, expenses and attendance, sent each evening.

---

## ✅ Done
- 2026-11-27 · Fresh to-do list started.
- 2026-11-27 · **A-4 · Everyone sees which account money went to / came from**: order payments and expenses show the account with its owner ("Canara Current · Ganapati") and who recorded them; your own accounts keep your nicknames. Picking an account for a new entry is unchanged (Cash + your own).
- 2026-11-27 · **A-5 · Only the person who recorded a payment or expense can change it**: others see it read-only, and the server refuses changes from anyone else (web too). First piece of roles: `users.role`, with **Vishwa = owner**, who can change anything. The rule lives in one place (`backend/src/auth/record-access.ts`), so A-2 roles extend it. Old entries without a recorder were given one: the owner of the bank account they used, otherwise Vishwa (`deploy/one-off/20261127_a5_owner_and_recorders.sql`). Labour payments are not covered yet.
- 2026-11-27 · **O-9 · Always-visible order search**: a permanent search bar on the Orders tab, finding customer name, phone or order number.
