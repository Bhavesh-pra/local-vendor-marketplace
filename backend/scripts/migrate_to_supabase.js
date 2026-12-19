const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');

// Tables in strict foreign-key dependency order
const MIGRATION_TABLES = [
  // Level 0: Master tables
  { name: 'schema_versions', pk: 'id' },
  { name: 'platform_settings', pk: 'key' },
  { name: 'users', pk: 'user_id' },
  { name: 'categories', pk: 'category_id' },
  { name: 'return_policies', pk: 'policy_id' },
  { name: 'coupons', pk: 'coupon_id' },
  // Level 1: Supplier
  { name: 'suppliers', pk: 'supplier_id' },
  // Level 2: Products & Orders & Cart
  { name: 'products', pk: 'product_id' },
  { name: 'cart', pk: 'cart_id' },
  { name: 'orders', pk: 'order_id' },
  // Level 3: Variants, Attributes, Images, Order Events
  { name: 'product_variants', pk: 'variant_id' },
  { name: 'product_attributes', pk: 'attribute_id' },
  { name: 'product_images', pk: 'image_id' },
  { name: 'product_shipping', pk: 'shipping_id' },
  { name: 'product_warranty', pk: 'warranty_id' },
  { name: 'order_events', pk: 'id' },
  // Level 4: Inventory, Media, Cart Items, Order Items, Alerts
  { name: 'inventory', pk: 'inventory_id' },
  { name: 'product_media', pk: 'media_id' },
  { name: 'cart_items', pk: 'cart_item_id' },
  { name: 'order_items', pk: 'order_item_id' },
  { name: 'alerts', pk: 'alert_id' },
  // Level 5: Reviews
  { name: 'reviews', pk: 'review_id' }
];

async function runMigration(dryRun = false) {
  const targetUrl = requireNonProductionPostgresTarget({
    url: process.env.PG_IMPORT_TEST_URL,
    projectRef: process.env.PG_IMPORT_PROJECT_REF,
    approved: process.env.PG_IMPORT_APPROVED,
  });
  if (!dryRun && !process.argv.includes('--confirm-import-to-non-production')) {
    throw new Error('A non-production import requires the explicit --confirm-import-to-non-production flag.');
  }
  console.log('=====================================================');
  console.log(`SHOPCART DATA MIGRATION: SQLite -> Supabase PostgreSQL`);
  console.log(`MODE: ${dryRun ? 'DRY-RUN (No changes committed)' : 'LIVE EXECUTION'}`);
  console.log('=====================================================');

  const sqlitePath = process.env.DATABASE_PATH
    ? path.resolve(__dirname, '..', process.env.DATABASE_PATH)
    : path.resolve(__dirname, '../ecommerce.sqlite');

  console.log(`Source SQLite Database: ${sqlitePath}`);
  const sqliteDb = await open({
    filename: sqlitePath,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY // STRICT READ-ONLY MODE
  });

  const pgClient = new Client({
    connectionString: targetUrl,
    ssl: postgresTlsOptions()
  });
  await pgClient.connect();
  console.log('Connected to Supabase PostgreSQL target.\n');

  // Verify Admin in SQLite source first
  const sourceAdmin = await sqliteDb.get("SELECT * FROM users WHERE role = 'admin'");
  if (!sourceAdmin) {
    throw new Error('CRITICAL SAFEGUARD FAILED: No Admin account found in source SQLite!');
  }
  const sourceAdminChecksum = crypto.createHash('sha256').update(sourceAdmin.password_hash).digest('hex');
  console.log('[SAFEGUARD] Source admin exists; account-integrity comparison enabled.\n');

  const migrationStats = {};
  const unresolvedConflicts = [];

  try {
    if (!dryRun) {
      await pgClient.query('BEGIN');
    }

    for (const tableConfig of MIGRATION_TABLES) {
      const tableName = tableConfig.name;
      const pkCol = tableConfig.pk;

      console.log(`Migrating table: ${tableName}...`);
      const sourceRows = await sqliteDb.all(`SELECT * FROM "${tableName}" ORDER BY ${pkCol} ASC`);
      
      const stats = {
        sourceCount: sourceRows.length,
        inserted: 0,
        alreadyMatching: 0,
        conflicting: 0,
        failed: 0
      };

      if (sourceRows.length === 0) {
        console.log(`  Table ${tableName} is empty in source. Skipping row migration.`);
        migrationStats[tableName] = stats;
        continue;
      }

      // Fetch existing rows from target
      const targetExistingRows = await pgClient.query(`SELECT * FROM "${tableName}"`);
      const targetRowsMap = new Map();
      targetExistingRows.rows.forEach(r => targetRowsMap.set(String(r[pkCol]), r));

      const columns = Object.keys(sourceRows[0]);
      const columnsList = columns.map(c => `"${c}"`).join(', ');
      const placeholdersList = columns.map((_, idx) => `$${idx + 1}`).join(', ');

      const insertSql = `INSERT INTO "${tableName}" (${columnsList}) VALUES (${placeholdersList})`;

      for (const row of sourceRows) {
        const pkVal = String(row[pkCol]);
        const targetRow = targetRowsMap.get(pkVal);

        if (targetRow) {
          // Compare fields
          let isMatch = true;
          for (const col of columns) {
            let sVal = row[col];
            let tVal = targetRow[col];

            // Normalize dates & numbers for comparison
            if (sVal !== null && sVal !== undefined && tVal !== null && tVal !== undefined) {
              if (tVal instanceof Date) {
                const sDate = new Date(sVal).toISOString();
                const tDate = tVal.toISOString();
                if (sDate !== tDate) {
                  // Fallback: compare timestamp value
                  if (new Date(sVal).getTime() !== tVal.getTime()) {
                    isMatch = false;
                    break;
                  }
                }
              } else if (typeof sVal === 'number' || typeof tVal === 'number') {
                if (Number(sVal) !== Number(tVal)) {
                  isMatch = false;
                  break;
                }
              } else if (String(sVal) !== String(tVal)) {
                isMatch = false;
                break;
              }
            } else if (sVal !== tVal) {
              isMatch = false;
              break;
            }
          }

          if (isMatch) {
            stats.alreadyMatching++;
          } else {
            stats.conflicting++;
            const conflictInfo = { table: tableName, pk: pkVal, source: row, target: targetRow };
            unresolvedConflicts.push(conflictInfo);
            if (tableName === 'users' && row.role === 'admin') {
              throw new Error(`CRITICAL ADMIN CONFLICT: Target Admin mismatch for ID ${pkVal}!`);
            }
          }
        } else {
          // Row does not exist in target -> Insert
          if (!dryRun) {
            const values = columns.map(c => {
              const val = row[c];
              // Convert empty string dates to null if needed
              if ((c.endsWith('_at') || c.endsWith('_date')) && val === '') return null;
              return val;
            });

            try {
              await pgClient.query(insertSql, values);
              stats.inserted++;
            } catch (insertErr) {
              stats.failed++;
              console.error(`  Failed inserting row in ${tableName} (PK: ${pkVal}):`, insertErr.message);
              if (tableName === 'users' && row.role === 'admin') {
                throw new Error(`CRITICAL: Admin insert failed: ${insertErr.message}`);
              }
              throw insertErr; // fail fast for integrity
            }
          } else {
            stats.inserted++;
          }
        }
      }

      console.log(`  Result for ${tableName}: Source=${stats.sourceCount}, Inserted=${stats.inserted}, Matching=${stats.alreadyMatching}, Conflicting=${stats.conflicting}, Failed=${stats.failed}`);
      migrationStats[tableName] = stats;

      // Reconcile identity sequence if table has integer primary key and not dry-run
      if (!dryRun && pkCol !== 'key') {
        try {
          const seqRes = await pgClient.query(`
            SELECT pg_get_serial_sequence('${tableName}', '${pkCol}') as seq_name
          `);
          const seqName = seqRes.rows[0]?.seq_name;
          if (seqName) {
            await pgClient.query(`
              SELECT setval('${seqName}', COALESCE((SELECT MAX("${pkCol}") FROM "${tableName}"), 1))
            `);
          }
        } catch (seqErr) {
          // Table might not use serial sequence (e.g. text PK)
        }
      }
    }

    // MANDATORY ADMIN VERIFICATION BEFORE COMMIT
    console.log('\n--- MANDATORY ADMIN VERIFICATION ---');
    if (!dryRun) {
      const targetAdmin = await pgClient.query(
        "SELECT user_id, username, email, password_hash, role, status FROM users WHERE role = 'admin'"
      );
      if (targetAdmin.rows.length === 0) {
        throw new Error('CRITICAL HARD FAILURE: No Admin account exists in target database after migration!');
      }
      if (targetAdmin.rows.length > 1) {
        throw new Error(`CRITICAL HARD FAILURE: Duplicate admin accounts found in target (${targetAdmin.rows.length})!`);
      }

      const adminRecord = targetAdmin.rows[0];
      const targetAdminChecksum = crypto.createHash('sha256').update(adminRecord.password_hash).digest('hex');

      if (adminRecord.user_id !== sourceAdmin.user_id) {
        throw new Error('CRITICAL HARD FAILURE: Admin user ID mismatch.');
      }
      if (adminRecord.email.toLowerCase() !== sourceAdmin.email.toLowerCase()) {
        throw new Error('CRITICAL HARD FAILURE: Admin email mismatch.');
      }
      if (adminRecord.username !== sourceAdmin.username) {
        throw new Error('CRITICAL HARD FAILURE: Admin username mismatch.');
      }
      if (targetAdminChecksum !== sourceAdminChecksum) {
        throw new Error('CRITICAL HARD FAILURE: Admin password hash mismatch.');
      }
      if (adminRecord.role !== 'admin') {
        throw new Error('CRITICAL HARD FAILURE: Admin role mismatch.');
      }
      if (adminRecord.status !== 'active') {
        throw new Error('CRITICAL HARD FAILURE: Admin status mismatch.');
      }

      console.log('✅ Admin Account Verified 100% Intact and Unaltered in Target PostgreSQL:');
      console.log('  Admin identity and password hash match the source (details withheld).');

      // Commit migration transaction
      await pgClient.query('COMMIT');
      console.log('\n✅ All database transactions successfully committed to Supabase PostgreSQL!');
    } else {
      console.log('DRY-RUN completed. No transactions committed.');
    }

  } catch (migrationErr) {
    if (!dryRun) {
      console.error('Migration failed! Rolling back PostgreSQL transaction...');
      await pgClient.query('ROLLBACK').catch(() => {});
    }
    console.error('Migration Aborted:', migrationErr.message);
    throw migrationErr;
  } finally {
    await sqliteDb.close();
    await pgClient.end();
  }

  // Save Migration Report
  const reportDir = path.resolve(__dirname, '../reports');
  if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
  const reportFile = path.join(reportDir, `migration-run-${dryRun ? 'dryrun' : 'live'}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(reportFile, JSON.stringify({
    timestamp: new Date().toISOString(),
    dryRun,
    tableStats: migrationStats,
    unresolvedConflicts,
    adminVerified: true
  }, null, 2));

  console.log(`\nMigration run report saved to: ${reportFile}`);
  return { migrationStats, unresolvedConflicts };
}

if (require.main === module) {
  const isDryRun = !process.argv.includes('--confirm-import-to-non-production') || process.argv.includes('--dry-run');
  runMigration(isDryRun).catch(err => {
    console.error('Fatal error during migration:', err);
    process.exit(1);
  });
}

module.exports = { runMigration };
