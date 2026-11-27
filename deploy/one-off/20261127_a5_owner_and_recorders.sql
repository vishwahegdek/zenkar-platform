-- One-off data step for A-5 (2026-11-27), run once per server after migration 20261127120000_user_role:
--   sudo docker exec -i <db container> psql -U postgres order_book < deploy/one-off/20261127_a5_owner_and_recorders.sql
-- 1. Vishwa becomes the owner (can change anyone's records).
-- 2. Old entries with no recorder get one: whoever owns the bank account the money went to / came
--    from (only that person could pick their account), otherwise Vishwa. Entries recorded by the
--    locked 'admin' account go to Vishwa too. Nothing else changes (amounts, dates, accounts, updated_at).
\set ON_ERROR_STOP on
BEGIN;
UPDATE users SET role = 'owner' WHERE username = 'Vishwa';

-- Expenses: the owner of the account it was paid from, if any
UPDATE expenses e SET created_by_id = a.user_id
FROM ledger_entries le JOIN ledger_accounts a ON a.id = le.account_id
WHERE e.created_by_id IS NULL AND le.source_type = 'EXPENSE' AND le.source_id = e.id
  AND le.credit > 0 AND a.user_id IS NOT NULL;
UPDATE expenses SET created_by_id = (SELECT id FROM users WHERE username = 'Vishwa')
WHERE created_by_id IS NULL OR created_by_id = (SELECT id FROM users WHERE username = 'admin');

-- Order payments: the owner of the account it went into, if any
UPDATE payments p SET created_by_id = a.user_id
FROM ledger_accounts a
WHERE p.created_by_id IS NULL AND a.id = p.account_id AND a.user_id IS NOT NULL;
UPDATE payments SET created_by_id = (SELECT id FROM users WHERE username = 'Vishwa')
WHERE created_by_id IS NULL OR created_by_id = (SELECT id FROM users WHERE username = 'admin');
COMMIT;
