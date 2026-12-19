const path = require('path');
const fs = require('fs');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');

async function audit() {
  const targetUrl = requireNonProductionPostgresTarget({
    url: process.env.PG_PARITY_DATABASE_URL,
    projectRef: process.env.PG_PARITY_PROJECT_REF,
    approved: process.env.PG_PARITY_APPROVED,
  });
  console.log('=====================================================');
  console.log('PHASE 1: SQLite & Supabase PostgreSQL Migration Audit');
  console.log('=====================================================');

  const dbPath = process.env.DATABASE_PATH 
    ? path.resolve(__dirname, '..', process.env.DATABASE_PATH)
    : path.resolve(__dirname, '../ecommerce.sqlite');

  if (!fs.existsSync(dbPath)) {
    console.error('SQLite database file was not found.');
    process.exit(1);
  }

  // 1. Open SQLite DB
  const sqliteDb = await open({
    filename: dbPath,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY // READ ONLY MODE
  });

  console.log('\n--- 1. SQLite Schema Audit ---');
  const sqliteTables = await sqliteDb.all(
    "SELECT name, type, sql FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );
  console.log(`Total non-system tables/views in SQLite: ${sqliteTables.length}`);

  const tableSummary = [];
  const foreignKeysMap = {};
  const indexesMap = {};
  const triggersList = await sqliteDb.all("SELECT name, tbl_name, sql FROM sqlite_master WHERE type = 'trigger'");

  for (const t of sqliteTables) {
    if (t.type === 'table') {
      const countRes = await sqliteDb.get(`SELECT COUNT(*) as count FROM "${t.name}"`);
      const columns = await sqliteDb.all(`PRAGMA table_info("${t.name}")`);
      const fks = await sqliteDb.all(`PRAGMA foreign_key_list("${t.name}")`);
      const idxs = await sqliteDb.all(`PRAGMA index_list("${t.name}")`);

      tableSummary.push({
        name: t.name,
        type: t.type,
        rowCount: countRes.count,
        columnCount: columns.length,
        columns: columns.map(c => ({ name: c.name, type: c.type, notnull: c.notnull, pk: c.pk, dflt_value: c.dflt_value })),
        foreignKeys: fks,
        indexes: idxs
      });

      foreignKeysMap[t.name] = fks;
      indexesMap[t.name] = idxs;
    }
  }

  console.log('\n--- SQLite Tables and Row Counts ---');
  tableSummary.forEach(t => {
    console.log(`  Table: ${t.name.padEnd(25)} | Rows: ${String(t.rowCount).padStart(6)} | Columns: ${t.columnCount}`);
  });

  console.log('\n--- SQLite Triggers ---');
  triggersList.forEach(trg => {
    console.log(`  Trigger: ${trg.name} ON ${trg.tbl_name}`);
  });

  // 2. Identify and Audit Admin Accounts
  console.log('\n--- 2. Admin Accounts Identification & Audit ---');
  // Check users table schema
  const users = await sqliteDb.all('SELECT user_id, role, status FROM users');
  console.log(`Total users in SQLite: ${users.length}`);

  const rolesFound = {};
  users.forEach(u => {
    rolesFound[u.role] = (rolesFound[u.role] || 0) + 1;
  });
  console.log('User roles distribution:', rolesFound);

  const adminUsers = users.filter(u => u.role === 'admin');
  console.log(`Admin accounts count: ${adminUsers.length}`);

  const adminManifest = [];

  for (const admin of adminUsers) {
    const manifestItem = {
      role: admin.role,
      status: admin.status,
      references: {}
    };

    // Check relationships in other tables
    // suppliers
    const sup = await sqliteDb.get('SELECT COUNT(*) AS c FROM suppliers WHERE user_id = ?', [admin.user_id]);
    manifestItem.references.suppliers_count = sup.count;

    // orders
    const ord = await sqliteDb.get("SELECT COUNT(*) as c FROM orders WHERE user_id = ?", [admin.user_id]);
    manifestItem.references.orders_count = ord.count;

    // purchase_orders created_by or supplier_id
    const poCreated = await sqliteDb.get("SELECT COUNT(*) as c FROM purchase_orders WHERE created_by = ?", [admin.user_id]);
    const poSupplier = await sqliteDb.get("SELECT COUNT(*) as c FROM purchase_orders WHERE supplier_id = ?", [admin.user_id]);
    manifestItem.references.purchase_orders_created_count = poCreated.count;
    manifestItem.references.purchase_orders_supplier_count = poSupplier.count;

    // inventory_movements actor_user_id
    const invMov = await sqliteDb.get("SELECT COUNT(*) as c FROM inventory_movements WHERE actor_user_id = ?", [admin.user_id]);
    manifestItem.references.inventory_movements_actor_count = invMov.count;

    // reviews
    const rev = await sqliteDb.get("SELECT COUNT(*) as c FROM reviews WHERE user_id = ?", [admin.user_id]);
    manifestItem.references.reviews_count = rev.count;

    // cart
    const crt = await sqliteDb.get("SELECT COUNT(*) as c FROM cart WHERE user_id = ?", [admin.user_id]);
    manifestItem.references.cart_count = crt.count;

    // notifications
    const notifs = await sqliteDb.get("SELECT COUNT(*) as c FROM notifications WHERE user_id = ?", [admin.user_id]);
    manifestItem.references.notifications_count = notifs.count;

    adminManifest.push(manifestItem);

    console.log(`  Admin account audited (${manifestItem.status}); related record counts collected.`);
  }

  // 3. Inspect Supabase PostgreSQL Target
  console.log('\n--- 3. Supabase PostgreSQL Target Audit ---');
  let pgClient = null;
  let targetTables = [];
  let targetAdminCount = 0;
  let targetConnected = false;

  try {
    pgClient = new Client({
      connectionString: targetUrl,
      options: '-c default_transaction_read_only=on',
      ssl: postgresTlsOptions()
    });
    await pgClient.connect();
    targetConnected = true;
    console.log('Successfully connected to Supabase PostgreSQL database.');

    const pgVersion = await pgClient.query('SELECT version()');
    console.log(`PostgreSQL Engine: ${pgVersion.rows[0].version}`);

    const existingTablesRes = await pgClient.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);

    targetTables = existingTablesRes.rows.map(r => r.table_name);
    console.log(`Target database contains ${targetTables.length} tables in public schema:`, targetTables);

    if (targetTables.includes('users')) {
      const pgUsersRes = await pgClient.query('SELECT COUNT(*) as count FROM users');
      console.log(`Existing rows in target users table: ${pgUsersRes.rows[0].count}`);

      const pgAdminsRes = await pgClient.query("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'");
      targetAdminCount = Number(pgAdminsRes.rows[0].count);
      console.log(`Existing Admin accounts in target: ${targetAdminCount}`);
    } else {
      console.log('Target database does NOT have a "users" table yet.');
    }

    // Check all existing target tables row counts
    for (const tName of targetTables) {
      const rCount = await pgClient.query(`SELECT COUNT(*) as count FROM "${tName}"`);
      console.log(`  Target Table: ${tName.padEnd(25)} | Rows: ${rCount.rows[0].count}`);
    }

  } catch (err) {
      console.error('Target PostgreSQL connection or inspection failed. Check DATABASE_URL and TLS settings.');
  } finally {
    if (pgClient) {
      await pgClient.end();
    }
  }

  // 4. Save Audit Manifest
  const auditResult = {
    timestamp: new Date().toISOString(),
    sourceDatabase: {
      type: 'SQLite',
      tableCount: tableSummary.length,
      tables: tableSummary,
      triggers: triggersList
    },
    adminManifest,
    targetDatabase: {
      type: 'Supabase PostgreSQL',
      connected: targetConnected,
      existingTables: targetTables,
      existingAdmins: targetAdminCount
    }
  };

  const auditDir = path.resolve(__dirname, '../reports');
  if (!fs.existsSync(auditDir)) {
    fs.mkdirSync(auditDir, { recursive: true });
  }
  const auditFilePath = path.join(auditDir, `migration-audit-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(auditFilePath, JSON.stringify(auditResult, null, 2));
  console.log(`\nAudit Manifest successfully saved to: ${auditFilePath}`);

  await sqliteDb.close();
}

audit().catch(err => {
  console.error('Fatal error during audit:', err);
  process.exit(1);
});
