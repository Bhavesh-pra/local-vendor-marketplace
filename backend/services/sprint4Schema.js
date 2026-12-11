const STORE_ORDER_STATUSES = "'pending','confirmed','packed','ready_for_pickup','out_for_delivery','completed','cancelled','returned'";
const ORDER_EVENT_STATUSES = "'placed','pending','confirmed','packed','ready_for_pickup','out_for_delivery','completed','cancelled','returned','processing','shipped','delivered'";

async function ensureSqliteStatusConstraint(database) {
  const schema = await database.get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'orders'");
  const definition = schema?.sql || '';
  if (STORE_ORDER_STATUSES.split(',').every((status) => definition.includes(status))) return;

  const createTable = definition
    .replace(/^(CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?)(?:["`]orders["`]|\[orders\]|orders)/i, '$1orders_sprint4')
    .replace(/status\s+TEXT\s+NOT\s+NULL\s+DEFAULT\s+'pending'\s+CHECK\s*\(\s*status\s+IN\s*\([^)]*\)\s*\)/i,
      `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (${STORE_ORDER_STATUSES}))`);
  if (createTable === definition || !createTable.includes(STORE_ORDER_STATUSES)) {
    throw new Error('Could not safely update the SQLite orders status constraint.');
  }

  const columns = await database.all('PRAGMA table_info(orders)');
  const columnNames = columns.map((column) => `"${column.name.replace(/"/g, '""')}"`).join(', ');
  const selectedColumns = columns.map((column) => column.name === 'status'
    ? `CASE status WHEN 'processing' THEN 'confirmed' WHEN 'shipped' THEN 'out_for_delivery' WHEN 'delivered' THEN 'completed' ELSE status END AS "status"`
    : `"${column.name.replace(/"/g, '""')}"`).join(', ');
  const indexes = await database.all("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'orders' AND sql IS NOT NULL");
  await database.run('PRAGMA foreign_keys = OFF');
  try {
    await database.run('BEGIN TRANSACTION');
    await database.run(createTable);
    await database.run(`INSERT INTO orders_sprint4 (${columnNames}) SELECT ${selectedColumns} FROM orders`);
    await database.run('DROP TABLE orders');
    await database.run('ALTER TABLE orders_sprint4 RENAME TO orders');
    for (const index of indexes) await database.run(index.sql);
    await database.run('COMMIT');
  } catch (err) {
    try { await database.run('ROLLBACK'); } catch { /* transaction may not have started */ }
    throw err;
  } finally {
    await database.run('PRAGMA foreign_keys = ON');
  }
}

async function ensureSqliteOrderEventConstraint(database) {
  const schema = await database.get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'order_events'");
  const definition = schema?.sql || '';
  if (!definition || ORDER_EVENT_STATUSES.split(',').every((status) => definition.includes(status))) return;

  const createTable = definition
    .replace(/^(CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?)(?:["`]order_events["`]|\[order_events\]|order_events)/i, '$1order_events_sprint4')
    .replace(/status\s+TEXT\s+NOT\s+NULL\s+CHECK\s*\(\s*status\s+IN\s*\([^)]*\)\s*\)/i,
      `status TEXT NOT NULL CHECK (status IN (${ORDER_EVENT_STATUSES}))`);
  if (createTable === definition || !createTable.includes(ORDER_EVENT_STATUSES)) {
    throw new Error('Could not safely update the SQLite order event status constraint.');
  }

  const columns = await database.all('PRAGMA table_info(order_events)');
  const columnNames = columns.map((column) => `"${column.name.replace(/"/g, '""')}"`).join(', ');
  const indexes = await database.all("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'order_events' AND sql IS NOT NULL");
  await database.run('PRAGMA foreign_keys = OFF');
  try {
    await database.run('BEGIN TRANSACTION');
    await database.run(createTable);
    await database.run(`INSERT INTO order_events_sprint4 (${columnNames}) SELECT ${columnNames} FROM order_events`);
    await database.run('DROP TABLE order_events');
    await database.run('ALTER TABLE order_events_sprint4 RENAME TO order_events');
    for (const index of indexes) await database.run(index.sql);
    await database.run('COMMIT');
  } catch (err) {
    try { await database.run('ROLLBACK'); } catch { /* transaction may not have started */ }
    throw err;
  } finally {
    await database.run('PRAGMA foreign_keys = ON');
  }
}

async function ensureSprint4Schema(database) {
  if (database.isPostgres) {
    const column = await database.get("SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'substitution_preference'");
    if (!column) await database.run("ALTER TABLE orders ADD COLUMN substitution_preference TEXT NOT NULL DEFAULT 'contact_first'");
    const checks = await database.all("SELECT conname, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = 'public.orders'::regclass AND contype = 'c'");
    const statusChecks = checks.filter((check) => /\bstatus\b/i.test(check.definition || ''));
    const isCurrent = (check) => STORE_ORDER_STATUSES.split(',').every((status) => check.definition?.includes(status));
    if (!statusChecks.some(isCurrent) || statusChecks.some((check) => !isCurrent(check))) {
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
  } else {
    const columns = await database.all('PRAGMA table_info(orders)');
    if (!columns.some((column) => column.name === 'substitution_preference')) {
      await database.run("ALTER TABLE orders ADD COLUMN substitution_preference TEXT NOT NULL DEFAULT 'contact_first'");
    }
    await ensureSqliteStatusConstraint(database);
    await ensureSqliteOrderEventConstraint(database);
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
