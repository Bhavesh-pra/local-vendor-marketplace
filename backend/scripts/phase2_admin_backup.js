const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');

async function runAdminBackupAndSafeguards() {
  const targetUrl = requireNonProductionPostgresTarget({
    url: process.env.PG_PARITY_DATABASE_URL,
    projectRef: process.env.PG_PARITY_PROJECT_REF,
    approved: process.env.PG_PARITY_APPROVED,
  });
  console.log('=====================================================');
  console.log('PHASE 2: Admin Data Backup & Safeguard Manifest');
  console.log('=====================================================');

  const sourceDbPath = path.resolve(__dirname, '../ecommerce.sqlite');
  const backupDir = path.resolve(__dirname, '../backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDbPath = path.join(backupDir, `ecommerce_pre_migration_${timestamp}.sqlite`);

  // 1. Create SQLite backup
  console.log(`\nStep 1: Creating verified backup of original SQLite database...`);
  console.log(`Source: ${sourceDbPath}`);
  console.log(`Target: ${backupDbPath}`);

  const sourceDb = await open({
    filename: sourceDbPath,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY
  });

  // Calculate source file SHA256
  const sourceBuffer = fs.readFileSync(sourceDbPath);
  const sourceHash = crypto.createHash('sha256').update(sourceBuffer).digest('hex');
  console.log(`Source SQLite size: ${sourceBuffer.length} bytes, SHA256: ${sourceHash}`);

  // Perform VACUUM INTO backup
  try {
    await sourceDb.run(`VACUUM INTO ?`, [backupDbPath]);
    console.log(`VACUUM INTO completed successfully.`);
  } catch (vacErr) {
    console.warn(`VACUUM INTO failed (${vacErr.message}), falling back to file copy.`);
    fs.copyFileSync(sourceDbPath, backupDbPath);
  }

  // Verify backup DB (open in standard mode so FTS5 integrity verification can read)
  const backupDb = await open({
    filename: backupDbPath,
    driver: sqlite3.Database
  });

  const integrityCheck = await backupDb.get('PRAGMA integrity_check');
  if (integrityCheck.integrity_check !== 'ok') {
    throw new Error(`Backup integrity check failed: ${JSON.stringify(integrityCheck)}`);
  }
  console.log(`Backup integrity check: PASS (${integrityCheck.integrity_check})`);

  const backupUserCount = await backupDb.get('SELECT COUNT(*) as c FROM users');
  console.log(`Backup verified: users table contains ${backupUserCount.c} rows.`);
  await backupDb.close();

  // 2. Identify Admin Accounts and build manifest
  console.log(`\nStep 2: Identifying Admin accounts and building secure manifest...`);
  const adminRows = await sourceDb.all(`
    SELECT * FROM users WHERE role = 'admin'
  `);

  if (adminRows.length === 0) {
    throw new Error('CRITICAL: No admin accounts found in SQLite database!');
  }
  console.log(`Found ${adminRows.length} Admin account(s).`);

  const manifest = [];
  for (const admin of adminRows) {
    // Check all related records
    const userTokens = await sourceDb.all('SELECT id, token_hash, ip_address, expires_at, created_at, revoked_at FROM refresh_tokens WHERE user_id = ?', [admin.user_id]);
    const userCart = await sourceDb.all('SELECT * FROM cart WHERE user_id = ?', [admin.user_id]);
    const userOrders = await sourceDb.all('SELECT order_id, order_number, status, total_amount, placed_at FROM orders WHERE user_id = ?', [admin.user_id]);
    const userReviews = await sourceDb.all('SELECT * FROM reviews WHERE user_id = ?', [admin.user_id]);
    const userSuppliers = await sourceDb.all('SELECT * FROM suppliers WHERE user_id = ?', [admin.user_id]);
    const userInventoryMovements = await sourceDb.all('SELECT * FROM inventory_movements WHERE actor_user_id = ?', [admin.user_id]);
    const userNotifications = await sourceDb.all('SELECT * FROM notifications WHERE user_id = ?', [admin.user_id]);

    const item = {
      user_id: admin.user_id,
      username: admin.username,
      email: admin.email,
      role: admin.role,
      status: admin.status,
      phone: admin.phone,
      address_line_1: admin.address_line_1,
      address_line_2: admin.address_line_2,
      city: admin.city,
      state: admin.state,
      postal_code: admin.postal_code,
      country_code: admin.country_code,
      created_at: admin.created_at,
      updated_at: admin.updated_at,
      dependencies: {
        refresh_tokens_count: userTokens.length,
        cart_count: userCart.length,
        orders_count: userOrders.length,
        reviews_count: userReviews.length,
        suppliers_count: userSuppliers.length,
        inventory_movements_count: userInventoryMovements.length,
        notifications_count: userNotifications.length
      }
    };
    manifest.push(item);
  }

  // 3. Export separate Admin backup
  const adminBackupPath = path.join(backupDir, `admin_backup_${timestamp}.json`);
  fs.writeFileSync(adminBackupPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    sourceFile: sourceDbPath,
    sourceFileSha256: sourceHash,
    adminAccounts: adminRows, // Raw accounts including exact password_hash for emergency recovery
    manifest: manifest
  }, null, 2), { mode: 0o600 }); // restrict permissions
  console.log(`Separate secure Admin backup exported to: ${adminBackupPath}`);

  // 4. Inspect Target Database for conflicts
  console.log(`\nStep 3: Checking Supabase PostgreSQL for conflicting Admin or user accounts...`);
  const pgClient = new Client({
    connectionString: targetUrl,
    options: '-c default_transaction_read_only=on',
    ssl: postgresTlsOptions()
  });
  await pgClient.connect();

  let targetUsersTableExists = false;
  const tableCheckRes = await pgClient.query(`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_name = 'users'
    );
  `);
  targetUsersTableExists = tableCheckRes.rows[0].exists;

  let conflictCount = 0;
  if (targetUsersTableExists) {
    for (const a of manifest) {
      const conflictRes = await pgClient.query(`
        SELECT user_id, username, email, role, status 
        FROM users 
        WHERE user_id = $1 OR lower(email) = lower($2) OR lower(username) = lower($3)
      `, [a.user_id, a.email, a.username]);

      if (conflictRes.rows.length > 0) {
        conflictCount += conflictRes.rows.length;
      }
    }
  } else {
    console.log(`Target users table does not exist yet. No conflicts found.`);
  }

  if (conflictCount > 0) {
    console.error(`CRITICAL CONFLICT DETECTED IN TARGET DATABASE (${conflictCount} conflicting record(s)).`);
    throw new Error('Target database has conflicting accounts! Halting per safeguard rules.');
  } else {
    console.log('Zero conflicts detected in target database. Safe to proceed with migration plan.');
  }

  await pgClient.end();
  await sourceDb.close();

  console.log('\n=====================================================');
  console.log('PHASE 2 SAFEGUARDS COMPLETE:');
  console.log(`- Original SQLite backup: ${backupDbPath}`);
  console.log(`- Admin secure backup:    ${adminBackupPath}`);
  console.log(`- Admin accounts secured: ${manifest.length}`);
  console.log(`- Target conflicts:       None`);
  console.log('=====================================================');

  return {
    backupDbPath,
    adminBackupPath,
    manifestCount: manifest.length
  };
}

if (require.main === module) {
  runAdminBackupAndSafeguards().catch(err => {
    console.error('Phase 2 failure:', err.message);
    process.exit(1);
  });
}

module.exports = { runAdminBackupAndSafeguards };
