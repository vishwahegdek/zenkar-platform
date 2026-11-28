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
- [ ] **O-1 · Who owes me money** *(live 2026-11-28, `1d9af75`; owner to try it)*: customers with unpaid balances, biggest first, in two tabs: **Due now** (delivered, not fully paid) and **On delivery** (confirmed, not delivered yet). Enquiries, cancelled and closed orders don't count. Tap a customer for their orders and phone; tap an order to open it. Reached from the Orders tab's "Outstanding … Who owes ›" line.
  Done when: the totals match the books (`GET /orders/dues`), and every listed order opens.
  Later: a WhatsApp reminder with the balance filled in (owner: not now).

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
- [ ] **L-1 · Labour in the app** *(deployed to production 2026-11-27, `6db5317`; owner to try it on the phone)*: daily attendance and cash, and the person report, on the phone. **Same layout as the web's screens**, because the people who use them daily know where everything is; don't move things around.
  - **Auto-save:** no Save button. Every tick and cash amount saves by itself, with a small saved / not-saved mark per row. Cash saves when typing stops.
  - **Grouped:** **Sawmill** (no fingerprint device there) and **Factory floor**, split into **Present** and **Absent** (present = punched in on the fingerprint or marked present). Rows don't jump between groups while someone is entering: groups are refreshed on opening, pull-to-refresh or a date change.
  - **Unchanged:** the fingerprint in/out line, "from fingerprint" and settled-day lock work as today. Daily cash can be changed by anyone (not under A-5).
  Done when: the same day shows the same attendance and cash in the app and on the web; every change survives closing the app straight after; settled days can't be changed.
- [ ] **L-6 · Groups and section allocation**: each person has a fixed group, **Sawmill** or **Factory floor** (set in Manage). Factory-floor people move between **Beeboxes** and **Woodworking** during the day, so the **owner allocates their attended days later** (the same day or at the end of the week). A day can be split (e.g. ½ Beeboxes + ½ Woodworking), and a whole week can be allocated in one go and then the odd day fixed. Unallocated days show as "Not allocated yet". Owner only.
  Done when: every person has a group; for any week the owner can see and set each factory-floor person's days per section; labour days and wage cost per section show for a week or month.

### Next
- [ ] **L-7 · Who is working on what (Woodworking)**: assign a woodworking labourer to **an order** or to **a stock product** (from Products). The assignment carries on day after day until the work is done, or until I move them to something more urgent. Moving keeps the history. Built on the L-6 allocation: a Woodworking allocation can also name the order or product, so one record gives both section cost and order cost.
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
- **L-8 · "Clear" settlements**: settle a person with the balance set to zero (the difference written off) instead of carried forward. The server supports it, the web has no button, and all recent settlements are carry-forward. Low priority: how it should work in practice (when to write off, who decides) is not clear yet.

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
