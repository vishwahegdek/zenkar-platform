-- EST-02: lines and products saved without an estimate stored a JSON `null` instead of SQL NULL
-- (Prisma writes JSON null for `null` in a Json column). Harmless for the apps (both read as null),
-- but it makes "has an estimate" queries wrong. Production 2026-12-11: 362 order lines, 1 product.
-- The backend now writes Prisma.DbNull. Safe to re-run.
BEGIN;
UPDATE order_items SET estimate_data = NULL WHERE estimate_data IS NOT NULL AND jsonb_typeof(estimate_data::jsonb) = 'null';
UPDATE products    SET estimate_data = NULL WHERE estimate_data IS NOT NULL AND jsonb_typeof(estimate_data::jsonb) = 'null';
SELECT 'order_items json-null left', count(*) FROM order_items WHERE jsonb_typeof(estimate_data::jsonb) = 'null'
UNION ALL SELECT 'products json-null left', count(*) FROM products WHERE jsonb_typeof(estimate_data::jsonb) = 'null'
UNION ALL SELECT 'order_items with estimate', count(*) FROM order_items WHERE jsonb_typeof(estimate_data::jsonb) = 'object'
UNION ALL SELECT 'products with estimate', count(*) FROM products WHERE jsonb_typeof(estimate_data::jsonb) = 'object';
COMMIT;
