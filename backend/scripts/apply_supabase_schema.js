require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { postgresTlsOptions } = require('../securityConfig');

async function applySchema() {
  console.log('=====================================================');
  console.log('Applying Supabase PostgreSQL Schema Migration');
  console.log('=====================================================');

  const schemaFile = path.resolve(__dirname, '../migrations/supabase/01_init_supabase_schema.sql');
  if (!fs.existsSync(schemaFile)) {
    throw new Error(`Schema file not found at: ${schemaFile}`);
  }

  const sql = fs.readFileSync(schemaFile, 'utf8');

  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: postgresTlsOptions()
  });

  try {
    await client.connect();
    console.log('Connected to Supabase PostgreSQL.');

    // Execute within transaction
    await client.query('BEGIN');
    console.log('Executing schema DDL...');
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Schema migration successfully applied and committed.');

    // Verify created tables
    const res = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);
    console.log(`\nVerified ${res.rows.length} public tables in Supabase:`);
    res.rows.forEach(r => console.log('  [TABLE]', r.table_name));

  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Failed to apply schema:', err.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  applySchema();
}

module.exports = { applySchema };
