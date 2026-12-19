const STORE_ORDER_STATUSES = "'pending','confirmed','packed','ready_for_pickup','out_for_delivery','completed','cancelled','returned'";

async function ensureSprint4Schema(database) {
  const column = await database.get("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'substitution_preference'");
  if (!column) await database.run("ALTER TABLE orders ADD COLUMN substitution_preference TEXT NOT NULL DEFAULT 'contact_first'");
  const checks = await database.all("SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = 'public.orders'::regclass AND contype = 'c'");
  const statusChecks = checks.filter(check => /\bstatus\b/i.test(check.definition || ''));
  const isCurrent = check => STORE_ORDER_STATUSES.split(',').every(status => check.definition?.includes(status));
  if (!statusChecks.some(isCurrent) || statusChecks.some(check => !isCurrent(check))) {
    for (const check of statusChecks) {
      const constraintName = String(check.conname).replace(/"/g, '""');
      await database.run(`ALTER TABLE orders DROP CONSTRAINT IF EXISTS "${constraintName}"`);
    }
    await database.run(`UPDATE orders SET status = CASE status
      WHEN 'processing' THEN 'confirmed'
      WHEN 'shipped' THEN 'out_for_delivery'
      WHEN 'delivered' THEN 'completed'
      ELSE status END
      WHERE status IN ('processing', 'shipped', 'delivered')`);
    await database.run(`ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN (${STORE_ORDER_STATUSES}))`);
  }
  await database.run("UPDATE orders SET fulfillment_method = 'delivery' WHERE fulfillment_method IS NULL OR fulfillment_method = ''");
  await database.run(`UPDATE orders SET status = CASE status
    WHEN 'processing' THEN 'confirmed'
    WHEN 'shipped' THEN 'out_for_delivery'
    WHEN 'delivered' THEN 'completed'
    ELSE status END
    WHERE status IN ('processing', 'shipped', 'delivered')`);
}

module.exports = { ensureSprint4Schema };
