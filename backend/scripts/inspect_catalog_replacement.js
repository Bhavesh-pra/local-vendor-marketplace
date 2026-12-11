require('dotenv').config({ quiet: true });
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: require('../securityConfig').postgresTlsOptions() });
(async () => {
  for (const table of ['products', 'product_variants', 'inventory', 'categories']) {
    console.log(table, (await pool.query('SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2', ['public', table])).rows);
  }
  console.log('dependencies', (await pool.query(`SELECT tc.table_name,kcu.column_name,ccu.table_name AS parent,rc.delete_rule FROM information_schema.table_constraints tc JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name=tc.constraint_name JOIN information_schema.referential_constraints rc ON rc.constraint_name=tc.constraint_name WHERE tc.constraint_type='FOREIGN KEY' AND ccu.table_name IN ('products','product_variants','inventory','order_items')`)).rows);
  console.log('history', (await pool.query('SELECT (SELECT count(*) FROM order_items) AS order_items, (SELECT count(*) FROM inventory_movements) AS movements')).rows);
})().catch(e => {console.error(e.message);process.exitCode=1;}).finally(()=>pool.end());
