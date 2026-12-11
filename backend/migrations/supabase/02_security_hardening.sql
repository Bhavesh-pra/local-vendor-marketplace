-- Apply before deploying the hardened checkout.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
-- Existing installations must reconcile supplier IDs before applying this FK.
ALTER TABLE supplier_payouts DROP CONSTRAINT IF EXISTS supplier_payouts_supplier_id_fkey;
ALTER TABLE supplier_payouts ADD CONSTRAINT supplier_payouts_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id);
