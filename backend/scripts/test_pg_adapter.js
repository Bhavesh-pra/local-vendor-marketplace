require('dotenv').config();
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { postgresTlsOptions } = require('../securityConfig');

async function testPgAdapter() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const db = createPgAdapter(new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: postgresTlsOptions()
  }));

  try {
    const result = await db.get('SELECT 1 AS connection_ok');
    if (Number(result?.connection_ok) !== 1) throw new Error('Database connectivity check failed.');
    console.log('PostgreSQL adapter connectivity: PASS');
  } finally {
    await db.close();
  }
}

testPgAdapter().catch(() => {
  console.error('PostgreSQL adapter connectivity check failed. Verify DATABASE_URL and TLS settings.');
  process.exit(1);
});
