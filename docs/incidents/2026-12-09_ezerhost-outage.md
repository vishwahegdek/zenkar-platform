# Incident: Cloud server outage 9–10 Dec 2026 (Ezerhost ticket #072937)

**Server:** Ezerhost VPS `160.250.204.219` (order.zenkar.in, orderdemo.zenkar.in) · **Related:** OPS-04 in `docs/TECH_DEBT.md`
**Decision (owner, 2026-12-10):** keep this record. **If the problem repeats, raise it with Ezerhost and move to another provider.**

All times **IST**. Sources: Uptime Kuma on the shop Raspberry Pi (checks `http://160.250.204.219:3005` every 60 s; state changes below), the server's `last -x` boot/shutdown records and sshd journal, the Pi backup log, and our own checks from the laptop.

## Summary

| | From | To | Duration |
|---|---|---|---|
| Down (frozen, no ping/SSH/HTTPS) | 9 Dec 17:05 | 9 Dec 21:49 | 4 h 44 m |
| Up but disk stalled (I/O pressure 94–99 %, Postgres writes blocked; 3 short drops) | 9 Dec 21:49 | 10 Dec 00:38 | 2 h 49 m |
| Down (second migration, then unreachable) | 10 Dec 00:38 | 10 Dec 08:33 | 7 h 55 m |
| Unstable (6 reboots, 3 short drops) | 10 Dec 08:33 | 10 Dec 10:02 | 1 h 29 m |
| **Total disruption** | **9 Dec 17:05** | **10 Dec 10:02** | **≈ 17 h** (≈ 12 h 40 m fully down) |

Stable since 10 Dec 10:02 IST (disk I/O pressure ≈ 0 %). Data intact: Pi backup at 10:56 and live server both show 1333 orders / 1417 payments / 729 expenses / 13285 attendance rows. Newest order before the outage: 9 Dec 15:55.

## Timeline: ticket vs. measured

| Time | Ticket (Ezerhost / owner) | Measured |
|---|---|---|
| 9 Dec 17:05 | | **Kuma: down** (timeouts) |
| 18:37 | Owner opens ticket: VM "active" in dashboard but no SSH/HTTPS. *IP given as `103.100.222.103` (typo; real IP 160.250.204.219)* | Still down |
| 18:46 | Yasaswini K: "This is fixed. Please check." | **Still down** (Kuma) until 21:49. The wrong IP may explain the false "fixed" |
| 19:38 | Owner: still frozen. *IP given as `160.205.204.219` (typo)* | Still down |
| 20:44 | Pragati E: proposes migration to "another stable node", 2–3 h | |
| 20:58 | Owner: go ahead | |
| 21:47 | Pragati E: migration completed | Boot 21:47; **Kuma up 21:49** |
| ~21:57–22:14 | | Kuma: three 1-minute drops (21:57, 22:05, 22:13) |
| ~22:20 | | Our check: up 32 min, but **disk stalled**: I/O pressure 94–99 %, `jbd2/sda1`, Postgres checkpointer and queries stuck in D-state since boot. Website answered intermittently (one request 7 s) |
| 22:24 | Owner: reports disk I/O stall, asks for storage check / node move | |
| 10 Dec 00:35 | | Clean shutdown 00:35; **Kuma down 00:38** |
| 00:36 | Radoslav P: "Being migrated now" | |
| 01:28 | | VM booted (`last -x`), but **not reachable**: Kuma, ping and SSH all failing |
| 01:36 | Radoslav P: "Migration completed" | **Still down**, for another ~7 h |
| 07:41 | Owner: "Now the server is completely down" | Pi backup attempts failing (07:44: SSH timeout) |
| 07:49 | Neha M: "We are checking" | |
| 08:09–08:10 | | Shutdown + boot |
| 08:32 | | Boot; **Kuma up 08:33** |
| 08:33 | | **Pi backup succeeded** (within a minute of reachability) |
| 08:38–08:45 | | Shutdown, boot 08:45; Kuma down 08:40–08:46 |
| 08:59 | | Boot; Kuma down 08:55–09:00 |
| 09:21 | | **Clean shutdown**; Kuma down 09:23 |
| 09:56 | | Boot; Kuma up 09:57; **Pi backup 09:56:12** |
| 10:00, 10:02 | | Two more boots; stable from 10:02 |
| 10:12 | | **root password changed from the console** (`passwd`, no SSH session → provider) |
| 10:19–10:43 | | root logged in by password from `128.199.22.239` (same IP tried root after each reboot from 08:33; session ended by timeout) |
| 10:20 | Neha M: "VPS is connecting fine", **sends root username + password in the ticket** | Server healthy |

## Repeat: 10 Dec afternoon (after both migrations)

| Time (IST) | Measured |
|---|---|
| ~13:50 | Disk stalls again: I/O pressure 99.9 %, load 10, a Postgres UPDATE stuck 27+ min, website 5 s per request |
| 13:53–14:17 | **Kuma: down** (24 min) |
| 13:59 | Pi backup: first try timed out, second try OK |
| 14:27–14:32 | **Kuma: down** (5 min) |
| from ~14:32 | Recovered without a reboot; at 21:26 I/O pressure 0 %, load 0, all hourly backups OK |

| 11 Dec ~00:08 | Server rebooted again (seen at 08:05 IST as up 7 h 57 m); healthy afterwards, I/O pressure 0 % |

**Owner decision (10 Dec): move provider.** Comparing options, monthly billing only (no long prepay).

## Observations for the provider conversation

1. **"Fixed" / "migration completed" was said twice while the VM was still down** (18:46 on 9 Dec; 01:36 on 10 Dec, ~7 h before it was reachable). They don't seem to check reachability before replying.
2. **The first migration didn't fix the disk:** right after it, the VM's storage was stalled (I/O pressure 94–99 %). Only after the second migration and the morning's reboots did the disk become normal.
3. The provider **reset the root password and sent it in plain text** in the ticket (and its email notification). Root password SSH login is enabled on this server (`PermitRootLogin yes`, `PasswordAuthentication yes`). See *Follow-ups*.
4. Earlier history (Kuma, UTC dates converted to IST): short ~5-minute drops on 21, 23, 24, 25 (×3), 26 Nov, matching the ~7-minute freeze-and-reboot pattern in OPS-04; longer outages 27 Nov (29 min), 30 Nov (65 min), 2 Dec (16 min), 5 Dec 00:02–07:28 (7 h 26 m, `EHOSTUNREACH`, no reboot on the server; network path, cause unconfirmed, could be the Pi's own internet), 7 Dec 01:44–02:54 (70 min). Note: the Kuma check runs from the shop Pi, so a home-internet outage also looks like "down".
5. Our own mistakes to avoid next time: the ticket was opened with a **wrong IP** (`103.100.222.103`) and later another typo (`160.205.204.219`). Always paste **160.250.204.219**.

## What we did

- **Hourly off-site backups** to the Pi (`deploy/pi/zenkar-db-backup.sh`): retries every minute, so it caught the server within seconds of each recovery (08:33, 09:56).
- **Read-only local copy** of the app on the Pi: http://192.168.68.115:8090 (shop Wi-Fi), refreshed after every backup.
- Removed 14 GB of unused Docker images on the server (disk 57 % → 27 %).

## Follow-ups

- [ ] **Change the root password** (the one in the ticket is exposed in email) and turn off root password login over SSH (`PermitRootLogin prohibit-password`); owner approval needed. The provider keeps console access regardless.
- [ ] sshd shows **226 failed logins from `103.212.121.163`** since 9 Dec (bot). fail2ban is running but did not stop it; check its sshd jail.
- [ ] Ask Ezerhost: root cause on the old node; confirm the VM is now on new hardware; confirm `128.199.22.239` is their support IP.
- [ ] **If it happens again:** escalate with this record and move provider (plan + comparison to prepare).
- [ ] Live replication to the Pi once stable for a day (owner to approve).
