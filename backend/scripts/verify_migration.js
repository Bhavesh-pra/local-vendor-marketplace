const path = require('path');
const fs = require('fs');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');

async function verifyMigration() {
  const targetUrl = requireNonProductionPostgresTarget({
    url: process.env.PG_PARITY_DATABASE_URL,
    projectRef: process.env.PG_PARITY_PROJECT_REF,
    approved: process.env.PG_PARITY_APPROVED,
  });
  console.log('=====================================================');
  console.log('PHASE 5: Independent Post-Migration Verification');
  console.log('=====================================================');

  const sqlitePath = process.env.DATABASE_PATH
    ? path.resolve(__dirname, '..', process.env.DATABASE_PATH)
    : path.resolve(__dirname, '../ecommerce.sqlite');

  const sqliteDb = await open({
    filename: sqlitePath,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY
  });

  const pgClient = new Client({
    connectionString: targetUrl,
    options: '-c default_transaction_read_only=on',
    ssl: postgresTlsOptions()
  });
  await pgClient.connect();

  const results = {
    timestamp: new Date().toISOString(),
    adminVerification: null,
    tableCountChecks: [],
    businessValueChecks: [],
    foreignKeyIntegrityChecks: [],
    sequenceChecks: [],
    overallStatus: 'PASS'
  };

  // ─── 1. MANDATORY ADMIN VERIFICATION ─────────────────────────────────────────
  console.log('\n--- 1. Mandatory Admin Account Verification ---');
  const sourceAdmin = await sqliteDb.get("SELECT * FROM users WHERE role = 'admin'");
  if (!sourceAdmin) throw new Error('FAIL: No Admin found in SQLite source database!');
  const targetAdminRes = await pgClient.query("SELECT * FROM users WHERE role = 'admin'");
  const targetAdmins = targetAdminRes.rows;

  if (targetAdmins.length === 0) {
    throw new Error('FAIL: No Admin found in Supabase PostgreSQL!');
  }
  if (targetAdmins.length > 1) {
    throw new Error(`FAIL: Multiple Admin accounts found in Supabase (${targetAdmins.length})!`);
  }

  const targetAdmin = targetAdmins[0];

  const adminChecks = {
    idMatch: targetAdmin.user_id === sourceAdmin.user_id,
    usernameMatch: targetAdmin.username === sourceAdmin.username,
    emailMatch: targetAdmin.email.toLowerCase() === sourceAdmin.email.toLowerCase(),
    roleMatch: targetAdmin.role === 'admin' && targetAdmin.role === sourceAdmin.role,
    statusMatch: targetAdmin.status === 'active' && targetAdmin.status === sourceAdmin.status,
    passwordHashMatch: targetAdmin.password_hash === sourceAdmin.password_hash
  };

  console.log('Admin Checks:', adminChecks);
  if (!Object.values(adminChecks).every(Boolean)) {
    results.overallStatus = 'FAIL';
    throw new Error('FAIL: Admin verification checks did not all pass!');
  }
  console.log('✅ Admin Account Verification: 100% PASSED');
  results.adminVerification = { checks: adminChecks };

  // ─── 2. ROW COUNTS RECONCILIATION ────────────────────────────────────────────
  console.log('\n--- 2. Row Counts Reconciliation ---');
  const tablesToVerify = [
    'users',
    'categories',
    'return_policies',
    'coupons',
    'platform_settings',
    'schema_versions',
    'suppliers',
    'products',
    'cart',
    'orders',
    'product_variants',
    'product_attributes',
    'product_images',
    'product_shipping',
    'product_warranty',
    'order_events',
    'inventory',
    'product_media',
    'cart_items',
    'order_items',
    'alerts',
    'reviews'
  ];

  for (const table of tablesToVerify) {
    const sRes = await sqliteDb.get(`SELECT COUNT(*) as count FROM "${table}"`);
    const tRes = await pgClient.query(`SELECT COUNT(*) as count FROM "${table}"`);
    const sCount = Number(sRes.count);
    const tCount = Number(tRes.rows[0].count);
    const match = sCount === tCount;

    console.log(`  ${table.padEnd(20)} | SQLite: ${String(sCount).padStart(5)} | Supabase: ${String(tCount).padStart(5)} | Match: ${match ? 'PASS' : 'FAIL'}`);
    results.tableCountChecks.push({ table, sqliteCount: sCount, supabaseCount: tCount, match });
    if (!match) {
      results.overallStatus = 'FAIL';
    }
  }

  // ─── 3. BUSINESS CRITICAL METRICS RECONCILIATION ─────────────────────────────
  console.log('\n--- 3. Business Critical Values Reconciliation ---');

  // Total Available Stock
  const sStock = await sqliteDb.get('SELECT SUM(available_stock) as s FROM inventory');
  const tStock = await pgClient.query('SELECT SUM(available_stock) as s FROM inventory');
  const stockMatch = Number(sStock.s) === Number(tStock.rows[0].s);
  console.log(`  Total Available Stock: SQLite=${sStock.s}, Supabase=${tStock.rows[0].s} (${stockMatch ? 'PASS' : 'FAIL'})`);
  results.businessValueChecks.push({ metric: 'Total Available Stock', sqlite: sStock.s, supabase: tStock.rows[0].s, match: stockMatch });

  // Total Reserved Stock
  const sResStock = await sqliteDb.get('SELECT SUM(reserved_stock) as s FROM inventory');
  const tResStock = await pgClient.query('SELECT SUM(reserved_stock) as s FROM inventory');
  const resStockMatch = Number(sResStock.s) === Number(tResStock.rows[0].s);
  console.log(`  Total Reserved Stock: SQLite=${sResStock.s}, Supabase=${tResStock.rows[0].s} (${resStockMatch ? 'PASS' : 'FAIL'})`);
  results.businessValueChecks.push({ metric: 'Total Reserved Stock', sqlite: sResStock.s, supabase: tResStock.rows[0].s, match: resStockMatch });

  // Total Orders Revenue
  const sOrders = await sqliteDb.get('SELECT ROUND(SUM(total_amount), 2) as s FROM orders');
  const tOrders = await pgClient.query('SELECT ROUND(SUM(total_amount), 2) as s FROM orders');
  const ordersMatch = Math.abs(Number(sOrders.s) - Number(tOrders.rows[0].s)) < 0.01;
  console.log(`  Total Orders Revenue: SQLite=${sOrders.s}, Supabase=${tOrders.rows[0].s} (${ordersMatch ? 'PASS' : 'FAIL'})`);
  results.businessValueChecks.push({ metric: 'Total Orders Revenue', sqlite: sOrders.s, supabase: tOrders.rows[0].s, match: ordersMatch });

  // Average Review Rating
  const sRating = await sqliteDb.get('SELECT ROUND(AVG(rating), 2) as s FROM reviews');
  const tRating = await pgClient.query('SELECT ROUND(AVG(rating), 2) as s FROM reviews');
  const ratingMatch = Math.abs(Number(sRating.s) - Number(tRating.rows[0].s)) < 0.01;
  console.log(`  Average Review Rating: SQLite=${sRating.s}, Supabase=${tRating.rows[0].s} (${ratingMatch ? 'PASS' : 'FAIL'})`);
  results.businessValueChecks.push({ metric: 'Average Review Rating', sqlite: sRating.s, supabase: tRating.rows[0].s, match: ratingMatch });

  // ─── 4. REFERENTIAL INTEGRITY & ORPHANS CHECK ────────────────────────────────
  console.log('\n--- 4. Target Foreign Key & Orphan Records Check ---');
  const fkChecks = [
    { title: 'Products with invalid supplier_id', sql: 'SELECT COUNT(*) FROM products p LEFT JOIN suppliers s ON p.supplier_id = s.supplier_id WHERE s.supplier_id IS NULL' },
    { title: 'Products with invalid category_id', sql: 'SELECT COUNT(*) FROM products p LEFT JOIN categories c ON p.category_id = c.category_id WHERE c.category_id IS NULL' },
    { title: 'Variants with invalid product_id', sql: 'SELECT COUNT(*) FROM product_variants pv LEFT JOIN products p ON pv.product_id = p.product_id WHERE p.product_id IS NULL' },
    { title: 'Inventory with invalid variant_id', sql: 'SELECT COUNT(*) FROM inventory i LEFT JOIN product_variants pv ON i.variant_id = pv.variant_id WHERE pv.variant_id IS NULL' },
    { title: 'Orders with invalid user_id', sql: 'SELECT COUNT(*) FROM orders o LEFT JOIN users u ON o.user_id = u.user_id WHERE u.user_id IS NULL' },
    { title: 'Order Items with invalid order_id', sql: 'SELECT COUNT(*) FROM order_items oi LEFT JOIN orders o ON oi.order_id = o.order_id WHERE o.order_id IS NULL' },
    { title: 'Reviews with invalid user_id', sql: 'SELECT COUNT(*) FROM reviews r LEFT JOIN users u ON r.user_id = u.user_id WHERE u.user_id IS NULL' }
  ];

  for (const check of fkChecks) {
    const res = await pgClient.query(check.sql);
    const count = Number(res.rows[0].count);
    const pass = count === 0;
    console.log(`  ${check.title}: ${count} (${pass ? 'PASS' : 'FAIL'})`);
    results.foreignKeyIntegrityChecks.push({ check: check.title, violations: count, pass });
    if (!pass) results.overallStatus = 'FAIL';
  }

  // ─── 5. IDENTITY SEQUENCE RECONCILIATION CHECK ───────────────────────────────
  console.log('\n--- 5. PostgreSQL Identity Sequence Reconciliation ---');
  const identityTables = [
    { table: 'users', col: 'user_id' },
    { table: 'products', col: 'product_id' },
    { table: 'product_variants', col: 'variant_id' },
    { table: 'orders', col: 'order_id' },
    { table: 'reviews', col: 'review_id' },
    { table: 'inventory', col: 'inventory_id' },
    { table: 'cart', col: 'cart_id' }
  ];

  for (const t of identityTables) {
    const maxRes = await pgClient.query(`SELECT MAX("${t.col}") as m FROM "${t.table}"`);
    const seqRes = await pgClient.query(`SELECT pg_get_serial_sequence('${t.table}', '${t.col}') as seq`);
    const seqName = seqRes.rows[0]?.seq;
    if (seqName) {
      const curValRes = await pgClient.query(`SELECT last_value FROM ${seqName}`);
      const maxVal = Number(maxRes.rows[0].m || 0);
      const curVal = Number(curValRes.rows[0]?.last_value || 0);
      const isOk = curVal >= maxVal;
      console.log(`  ${t.table}.${t.col}: Max ID=${maxVal}, Sequence Current=${curVal} (${isOk ? 'PASS' : 'WARN'})`);
      results.sequenceChecks.push({ table: t.table, column: t.col, maxId: maxVal, seqCurrent: curVal, isOk });
    }
  }

  await sqliteDb.close();
  await pgClient.end();

  // Save Verification Report
  const reportDir = path.resolve(__dirname, '../reports');
  const reportPath = path.join(reportDir, `verification-report-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2));

  console.log(`\n=====================================================`);
  console.log(`VERIFICATION RESULT: [${results.overallStatus}]`);
  console.log(`Report successfully written to: ${reportPath}`);
  console.log(`=====================================================`);

  return results;
}

if (require.main === module) {
  verifyMigration().catch(err => {
    console.error('Verification failed:', err.message);
    process.exit(1);
  });
}

module.exports = { verifyMigration };
