# Labour module: inventory of the web app (for the Android app, L-1 + L-6)

Written 2026-11-27. Lists everything users can see and do in the web's Labour screens today, so the Zenkar app keeps all of it ("familiar but finer"). Quirks the app should **not** copy are marked ⚠️.

Web sources: `frontend/src/pages/Labour/LabourEntry.jsx`, `LabourReport.jsx`, `LabourSettlements.jsx`, `LabourManage.jsx`, `LabourFingerprint.jsx`, `LabourAnalytics.jsx`. Server: `backend/src/labour/labour.service.ts`, `backend/src/biometric/*`.

**Data shape (production, 2026-11-27):**
- **People:** 37 active labourers, 20 of them matched to the fingerprint device. Wages run from ₹200 to ₹900 a day (11 different rates).
- **Attendance:** about **19 people present a day** (up to 31) over the last 60 days.
- **Payments:** 2,628 labour payments since Nov 2023, for 50 people.
  - 1,111 are the daily cash from the entry screen.
  - 68 were paid from a bank account rather than Cash.
  - 6 are negative (money given back).
- **Settlements:** 431 in total. All 148 in the last 4 months were *carry forward*.

## 1. Daily entry (`/labour/daily`, the main screen)
- **Date:** ‹ › arrows and a date field. Future days are not allowed; it opens on today.
- **One row per active labourer, A–Z (all 37):**
  - **Name:** tap it to open that person's report.
  - **Att.:** two boxes, **½** and **1**. Ticking one clears the other; both off means absent.
  - **Cash:** amount paid **in cash** to that person that day. Decimals and a minus sign are allowed.
- **Fingerprint (BIO-01/02/03):**
  - A line under the name: "👆 9:02 am – 6:15 pm · 9.2h", or "(no out)".
  - "👆 from fingerprint" when the attendance came from the device.
  - Saving here makes the day **manual**, which always wins over the device.
- **Settled days:** if the date falls inside a period already settled for that person, the row is dimmed and locked with a red "Settled" label. The server also skips such rows and the screen says "Not saved for X: this date is already settled" (LAB-01).
- **Save:** one big **SAVE UPDATES** bar at the bottom. It sends only rows that changed; with nothing changed it says "No changes to save."
- **Header buttons:** 👆 Fingerprint · 📊 Analytics · ⚙️ Manage.
- **How the cash is stored:** the day's cash becomes **one** labour payment from the **Cash** account, noted "Daily Labour Wage", with its ledger entry (labourer debit, Cash credit). Changing the amount replaces that day's cash payments; 0 removes them. Payments from bank accounts are never touched here.
- ⚠️ No sections: everyone is one long list.
- ⚠️ No totals: present count, man-days and cash paid today are not shown.
- ⚠️ No warning when you leave with unsaved ticks.
- ⚠️ Dark legacy colours; checkbox inputs are small on a phone.
- API:
  - `GET /labour/daily?date=YYYY-MM-DD` returns `[{ id, name, defaultDailyWage, attendance, attendanceSource, amount, lastSettlementDate }]`.
  - `POST /labour/daily { date, updates: [{ contactId, attendance, amount }] }` returns `{ skipped: [ids] }`.
  - `GET /biometric/day?date=` returns punches per person.

## 2. Person report (`/labour/report?labourerId=`)
- **Picking a person:** a searchable labourer picker.
- **Header:** name, wage (₹/day), and a **History** button for that person's settlements.
- **Which period:** by default the **current period**, from the day after their last settlement to today. A past settlement can be opened instead (`settlementId`), which shows that period as it was.
- **Opening balance row:** what was carried forward from the last settlement, + or −.
- **One row per date that has something:** attendance (½ / 1) and each payment with its account ("₹500 Cash", "₹2,000 SBI"). Negative payments are shown in blue.
- **Totals:**
  - **Work:** days × wage.
  - **Paid:** total paid, shown together with the opening balance.
  - **Balance:** opening + work − paid. Plus means we owe them; minus means they owe us (an advance).
- **Record payment:** amount, **account** (same picker as orders), note. The date is the date field in the header. It creates a labour payment and its ledger entry, from any account (not just Cash).
- **Settle up to a date:** a confirmation sheet, "Balance will be **Carried Forward** as Opening Balance for the next period". This saves a snapshot (days, work, paid, balance, wage) and books the wage expense in the ledger. The days up to that date are then locked.
  - The server also supports **Clear** ("balance zeroed, starts clean"; the difference is written off in the ledger), but the web has no button for it. All recent settlements are carry-forward.
- API:
  - `GET /labour/report?labourerId=&settlementId=&from=&to=`.
  - `POST /labour/:id/payment { amount, date, note, accountId }`.
  - `POST /labour/:id/settle { settlementDate, isCarryForward }`.
  - `GET /labour/:id/settlements`.

## 3. Settlement history (`/labour/settlements?labourerId=`)
- A list per person: **Period** (from–to), **Work**, **Paid**, **Bal**.
- Tapping one opens the report for that period.

## 4. Manage people (`/labour/manage`)
- A list with **search**.
- **Add:** name and wage (₹/day, required).
- **Edit:** name and wage. A wage change applies to unsettled days too, because the report multiplies all days by the current wage. The wage is only frozen at settlement.
- **Remove:** a soft delete (the person disappears from daily entry; history stays).
- ⚠️ No section (L-6).
- ⚠️ The device user ID is set on the Fingerprint page, not here.
- ⚠️ No phone number.
- API: `GET /labour`, `POST /labour { name, defaultDailyWage }`, `POST /labour/:id` (update), `DELETE /labour/:id`.

## 5. Fingerprint (`/labour/fingerprint`): stays on the web
Device status and approval, matching device users to labourers, and the day's punches with repeats. It's admin work and rare, so the app only **shows** punches (see 1).

## 6. Analytics (`/labour/analytics`): later
Man-days, attendance rate, trend, regularity per person, amount paid, for a date range. Not in the first app release (same as Expenses).

## Rules the app must keep
1. **Wage is per person** (`defaultDailyWage`), and is frozen only at settlement.
2. **Settled days are locked.** No attendance or daily-cash change on or before a person's last settlement date.
3. **Manual beats fingerprint.** Any save from daily entry makes that day manual, including clearing it (BIO-03).
4. **Daily cash is Cash only.** Other accounts are used through Record payment.
5. **Balance = opening + days × wage − paid.**
6. Not yet covered by the "only the person who recorded it can change it" rule (A-5): labour payments. This is open: should it apply to daily cash too?

## What changes for the app (proposal for the mockups)
- **L-6 sections:**
  - Each labourer gets a **section**: Beeboxes, Woodworking or Sawmill. That means a new `labourers.section` column (additive) and a field on Manage.
  - Daily entry is grouped by section, with a count per section and a "No section" group until everyone is assigned.
- **Daily entry in the app:**
  - **Big buttons:** Absent / ½ / Full instead of tiny checkboxes.
  - **Fingerprint shown first:** in–out times, and the day the device already filled in (the server does that automatically, BIO-02), marked as from fingerprint.
  - **Exceptions on top:** one punch only, no punch but marked present, and fingerprint vs manual disagreements.
  - **Totals:** present count and cash paid today.
  - **Safety:** an unsaved-changes guard, and settled rows locked and labelled.
- **Person screen:** the report (current period and past settlements), Record payment, and Settle (carry forward; Clear behind a second step, if wanted).
- **Manage:** add or edit a person with name, wage and section; remove.
- **Stays on the web:** fingerprint admin and analytics.

## Owner's decisions (2026-11-27)
- **Keep the attendance and report screens' layout as it is** on the web. The people who use them daily rely on where things are. The app copies the layout and changes only:
  - **Auto-save** (no Save button).
  - **Grouping:** Sawmill (no fingerprint device) and Factory floor, which is split into Present and Absent.
- **Groups:** Sawmill people are separate and fixed. Beeboxes and Woodworking share one factory floor and people move between them, sometimes several times a day. So the section is **not** fixed on the person: the **owner allocates** attended days to Beeboxes / Woodworking later, by day or by week, with split days allowed (L-6). This becomes the base for L-7 (orders / stock products).
- **Daily cash** can be changed by anyone (not under A-5).
- **Clear settlements:** kept in the to-do (L-8) with low priority; the app does carry-forward only.
- Superseded by the above: the "What changes for the app" proposal (big buttons, exceptions on top, totals) is **not** wanted for daily entry; the layout stays.
