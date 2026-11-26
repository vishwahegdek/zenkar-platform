# Fingerprint attendance: eSSL K21 Pro (BIO-01)

Started 2026-11-26. Tracked by ID `BIO-*` (commits: `git log --grep=BIO-`).

## How it works
```
[K21 Pro at the shop] --plain HTTP, outbound--> nginx :80 /iclock/ --> backend /api/iclock/* --> biometric_punches
                                                                            │
                                         web: Labour → 👆 Fingerprint  ◀───┘  (approve device, match people, daily punches)
                                         web: Labour Entry shows each labourer's in/out under their name
```
- The device uses its built-in **ADMS / Cloud Server** push (ZKTeco "iclock" protocol). It opens the connection, so nothing is opened at the shop and no PC or Pi is needed. Punches arrive within seconds (`Realtime=1`). If the internet or server is down, the device keeps the punches (80,000+) and sends them later.
- **Plain HTTP only:** these firmwares can't do HTTPS and don't follow redirects, so nginx serves `/iclock/` on port 80 without the HTTPS redirect (see Server setup).
- **Security:** a new serial number registers itself **disabled**; nothing is accepted until someone ticks *Enable* on the Fingerprint page. The device can be locked to the shop's internet address ("Only accept from …"). At most 20 devices can wait for approval. Passwords and card numbers sent by the device are never stored.
- **Storage:** every punch is stored once (device + user ID + time), so re-sends and full-history uploads don't duplicate. Times are read as **Indian time** (the device clock must be set to IST). `punch_date` is the Indian-time day.
- **Matching:** each labourer has a **device user ID** (`labourers.biometric_pin`), the number enrolled on the K21. Punches from unmatched user IDs are kept and shown in amber; matching a labourer later moves their earlier punches too.

## Code
| Part | Where |
| :--- | :--- |
| Protocol (parse punches / users, handshake reply) | `backend/src/biometric/iclock.protocol.ts` (+ `.spec.ts`) |
| Device endpoints `/api/iclock/{cdata,getrequest,devicecmd,registry}` (public, plain text) | `backend/src/biometric/iclock.controller.ts` |
| Storage, matching, day view; recent device messages (in memory, last 40) | `backend/src/biometric/biometric.service.ts` |
| Admin API `/api/biometric/{devices,people,labourers/:id/pin,day}` | `backend/src/biometric/biometric.controller.ts` |
| Tables `biometric_devices`, `biometric_punches`, `biometric_device_users`, column `labourers.biometric_pin` | migration `20261126090000_add_biometric_attendance` (additive) |
| Plain-text body reading for `/api/iclock` | `backend/src/main.ts` |
| Web page | `frontend/src/pages/Labour/LabourFingerprint.jsx` (`/labour/fingerprint`); in/out line in `LabourEntry.jsx` |

Protocol references: the community receivers [zk_push](https://github.com/t1nk333r/zk_push) (ERPNext; tested on a ZKTeco MB20-VL, firmware 6.60) and [s0x90/zkteco-adms](https://github.com/s0x90/zkteco-adms).

## Server setup (nginx on 160.250.204.219)
In the **port 80** `server` block of each site, before the HTTPS redirect:
```nginx
location /iclock/ {
    proxy_pass http://localhost:<backend port>/api/iclock/;   # 3001 production, 3002 staging
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 120s;
    client_max_body_size 20m;
}
```

The catch-all `default` site (the bare IP `160.250.204.219`) has the same `/iclock/` block pointing to production (3001), so a device configured with the IP works too.

## Device setup (K21 Pro)
**Menu → Comm. → Cloud Server Setting**:
- Server mode: ADMS
- Enable domain name: ON
- Server address: `order.zenkar.in` (or `orderdemo.zenkar.in` while testing)
- Port: 80
- HTTPS: off
- Proxy: off

This K21 Pro's menu has no port or HTTPS fields; it uses port 80 and plain HTTP.

Set the date and time to Indian time. Within a minute the device shows on Labour → Fingerprint, waiting for approval; tick **Enable**. On first contact it sends every punch it holds.

## Status
- [x] Backend receiver + storage + matching + day view; web Fingerprint page; in/out line on Labour Entry (2026-11-26)
- [x] Tested with a simulated device (handshake, punches as text and as form, re-sent batch, user list, poll, approval, matching, day view)
- [x] Deployed `47fde89` to staging and production (migration applied); nginx `/iclock/` exception on both sites' port-80 blocks, originals backed up in `~/nginx-backups/` on the server; checked over the internet (plain HTTP reaches the backend, everything else still redirects to HTTPS) (2026-11-26)
- [x] Real device connected and approved 2026-11-26: serial **PHY7261400715**, firmware Ver 8.0.4.3-20230213, push 2.4.1 (calls `cdata.aspx` / `getrequest.aspx`), configured with `order.zenkar.in`, from the shop's address 103.100.222.109. All 25 stored punches uploaded on approval; a live check-in arrived within about a second, Indian time correct.
- [x] Deployed BIO-02 (attendance from punches) to production 2026-11-26 (`4b9b3da`).
- [ ] Device users matched to labourers (Labour → Fingerprint)
- Note: after the server's abrupt restart (OPS-04, 2026-11-26 08:04 UTC) the K21 stopped polling; it needs a restart to reconnect. Watch for this after server restarts.
- [x] **Punches → attendance (BIO-02, 2026-11-26), owner's rule:** time from a labourer's first to last punch of the day: **more than 6 h = full day, more than 3 h = half day**, otherwise nothing (one punch = "no out punch", fix by hand). Overtime not needed. Filled in **automatically** when punches arrive and when a device user is matched (back-fills older days). Rows carry `attendance.source` (`manual` / `device`); the device **never changes a manual day** or a **settled period** (LAB-01). Labour Entry marks device days with "👆 from fingerprint"; a save there makes the day manual. Rule: `backend/src/biometric/attendance-rule.ts`.
- [x] **BIO-03 (2026-11-26):** a punch within **5 minutes** of the previous counted punch is a repeat tap: kept and shown "(repeat)", but not a check-out and not in the hours. **Manual always wins**, including clearing a day: if the labourer punched that day (or the device had set it), clearing keeps a manual 0 so later punches can't refill it; days with no punches are deleted as before.
- [x] In/Out/OT keys on the device: ignored for attendance (people press the wrong one); stored with each punch for reference. Suggested device setting: Punch State Mode Off.
- [ ] Who uses the device: labourers only, or office staff too? (Unmatched users are listed but never counted.)
- [ ] Later: device commands from the page (re-upload a date range, add / delete users), Android Labour screens showing punches.
