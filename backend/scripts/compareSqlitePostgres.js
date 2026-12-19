// Read-only parity comparison. Requires an explicitly approved non-production PG URL.
// Never reads DATABASE_URL or loads .env.
const fs = require('node:fs');
const path = require('node:path');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { Pool } = require('pg');
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');
const { REQUIRED_RUNTIME_TABLES } = require('../requiredSchema');
const BUSINESS_TABLES = REQUIRED_RUNTIME_TABLES;
const quote = name => `"${String(name).replace(/"/g,'""')}"`;
const stableJson = value => Array.isArray(value)
  ? `[${value.map(stableJson).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
    : JSON.stringify(value);
const canonical = (value, sourceType = '', targetType = '') => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  const source = String(sourceType).toLowerCase();
  const target = String(targetType).toLowerCase();
  if (target === 'json' || target === 'jsonb' || source === 'json' || source === 'jsonb') {
    let parsed = value;
    if (typeof value === 'string') {
      try { parsed = JSON.parse(value); } catch { return `invalid-json:${value}`; }
    }
    return stableJson(parsed);
  }
  if (target === 'boolean' || source === 'boolean') {
    if (value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true') return 'boolean:true';
    if (value === false || value === 0 || value === '0' || String(value).toLowerCase() === 'false') return 'boolean:false';
  }
  if (/(int|numeric|decimal|real|double|float)/.test(source) && /(int|numeric|decimal|real|double|float)/.test(target)) {
    const text = String(value).trim();
    const match = text.match(/^([+-]?)(\d+)(?:\.(\d*))?$/);
    if (match) {
      const integer = match[2].replace(/^0+(?=\d)/, '');
      const fraction = (match[3] || '').replace(/0+$/, '');
      const zero = /^0+$/.test(integer) && !fraction;
      return `${zero ? '' : match[1] === '-' ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`;
    }
  }
  return String(value);
};
const indexRowsByKey = (rows, primaryColumns) => {
  const byKey = new Map();
  let duplicateKeys = 0;
  for (const row of rows) {
    const key = JSON.stringify(primaryColumns.map(column => canonical(row[column])));
    if (byKey.has(key)) duplicateKeys++;
    else byKey.set(key, row);
  }
  return { byKey, duplicateKeys };
};
const outputPath = () => { const i=process.argv.indexOf('--output'); if(i<0||!process.argv[i+1])throw new Error('Use --output <new-json-file>; existing output is never overwritten.'); return path.resolve(process.argv[i+1]); };

async function main() {
  const url = requireNonProductionPostgresTarget({
    url: process.env.PG_PARITY_DATABASE_URL,
    projectRef: process.env.PG_PARITY_PROJECT_REF,
    approved: process.env.PG_PARITY_APPROVED,
  });
  const output = outputPath();
  if (fs.existsSync(output)) throw new Error('Output exists; refusing to overwrite it.');
  const parsed = new URL(url);
  const root = path.resolve(__dirname,'..');
  const sqlite = await open({ filename:path.join(root,'ecommerce.sqlite'), driver:sqlite3.Database, mode:sqlite3.OPEN_READONLY });
  const pool = new Pool({ connectionString:url, ssl:{rejectUnauthorized:true}, options:'-c default_transaction_read_only=on', max:1, connectionTimeoutMillis:10000, statement_timeout:60000, query_timeout:65000 });
  const result = { generated_at:new Date().toISOString(), source:'backend/ecommerce.sqlite (read-only)', target_database:decodeURIComponent(parsed.pathname.slice(1)), writes_performed:false, tables:[], sqlite_foreign_key_violations:{}, postgres_foreign_key_violations:{} };
  try {
    const sourceTables = new Set((await sqlite.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).map(row=>row.name));
    const targetTables = new Set((await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'")).rows.map(row=>row.table_name));
    const fkRows = await sqlite.all('PRAGMA foreign_key_check');
    for (const row of fkRows) result.sqlite_foreign_key_violations[row.table]=(result.sqlite_foreign_key_violations[row.table]||0)+1;
    const pgForeignKeys=(await pool.query(`
      SELECT child.relname AS child_table, parent.relname AS parent_table, c.conname,
             array_agg(ca.attname ORDER BY ck.ord) AS child_columns,
             array_agg(pa.attname ORDER BY ck.ord) AS parent_columns
      FROM pg_constraint c
      JOIN pg_class child ON child.oid=c.conrelid
      JOIN pg_namespace n ON n.oid=child.relnamespace AND n.nspname='public'
      JOIN pg_class parent ON parent.oid=c.confrelid
      CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY ck(attnum,ord)
      JOIN pg_attribute ca ON ca.attrelid=child.oid AND ca.attnum=ck.attnum
      JOIN LATERAL unnest(c.confkey) WITH ORDINALITY pk(attnum,ord) ON pk.ord=ck.ord
      JOIN pg_attribute pa ON pa.attrelid=parent.oid AND pa.attnum=pk.attnum
      WHERE c.contype='f'
      GROUP BY child.relname,parent.relname,c.conname
    `)).rows;
    for(const fk of pgForeignKeys){
      const join=fk.child_columns.map((col,i)=>`c.${quote(col)} = p.${quote(fk.parent_columns[i])}`).join(' AND ');
      const nonNull=fk.child_columns.map(col=>`c.${quote(col)} IS NOT NULL`).join(' AND ');
      const count=Number((await pool.query(`SELECT COUNT(*) AS count FROM public.${quote(fk.child_table)} c LEFT JOIN public.${quote(fk.parent_table)} p ON ${join} WHERE ${nonNull} AND p.${quote(fk.parent_columns[0])} IS NULL`)).rows[0].count);
      if(count)result.postgres_foreign_key_violations[`${fk.child_table}.${fk.conname}`]=count;
    }
    for (const table of BUSINESS_TABLES) {
      const inSource=sourceTables.has(table), inTarget=targetTables.has(table);
      if(!inSource&&!inTarget)continue;
      const item={table,source_present:inSource,target_present:inTarget};
      if(!inSource||!inTarget){result.tables.push(item);continue;}
      const sourceInfo=await sqlite.all(`PRAGMA table_info(${quote(table)})`);
      const targetInfo=(await pool.query('SELECT column_name, data_type, udt_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2',['public',table])).rows;
      const sourceCols=new Set(sourceInfo.map(c=>c.name)), targetCols=new Set(targetInfo.map(c=>c.column_name));
      const shared=[...sourceCols].filter(c=>targetCols.has(c));
      item.source_column_types = Object.fromEntries(sourceInfo.map(column => [column.name, column.type || '']));
      item.target_column_types = Object.fromEntries(targetInfo.map(column => [column.column_name, column.udt_name === 'jsonb' ? 'jsonb' : column.data_type]));
      const primary=sourceInfo.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
      item.source_columns=sourceInfo.length;item.target_columns=targetInfo.length;item.shared_columns=shared.length;
      item.source_only_columns=[...sourceCols].filter(c=>!targetCols.has(c));item.target_only_columns=[...targetCols].filter(c=>!sourceCols.has(c));
      const sourceRows=await sqlite.all(`SELECT * FROM ${quote(table)}`);
      const targetCount=Number((await pool.query(`SELECT COUNT(*) AS count FROM public.${quote(table)}`)).rows[0].count);
      item.source_count=sourceRows.length;item.target_count=targetCount;item.primary_key_columns=primary;
      if(!primary.length){item.primary_key_comparison='unavailable: no SQLite primary key';result.tables.push(item);continue;}
      if(primary.some(column=>!targetCols.has(column))||!shared.length){item.primary_key_comparison='unavailable: no shared primary key columns';result.tables.push(item);continue;}
      const targetRows=(await pool.query(`SELECT ${shared.map(quote).join(', ')} FROM public.${quote(table)}`)).rows;
      const { byKey: sourceByKey, duplicateKeys: duplicateSourceKeys } = indexRowsByKey(sourceRows, primary);
      const { byKey: targetByKey, duplicateKeys: duplicateTargetKeys } = indexRowsByKey(targetRows, primary);
      item.duplicate_source_primary_keys=duplicateSourceKeys;
      item.duplicate_target_primary_keys=duplicateTargetKeys;
      let overlap=0, missingInTarget=0, fieldMismatchRows=0, fieldMismatches=0;
      const sourceTypeByColumn = new Map(Object.entries(item.source_column_types));
      const targetTypeByColumn = new Map(Object.entries(item.target_column_types));
      for(const [key,src] of sourceByKey){const dst=targetByKey.get(key);if(!dst){missingInTarget++;continue}overlap++;let rowMismatch=false;for(const col of shared){if(canonical(src[col],sourceTypeByColumn.get(col),targetTypeByColumn.get(col))!==canonical(dst[col],sourceTypeByColumn.get(col),targetTypeByColumn.get(col))){fieldMismatches++;rowMismatch=true}}if(rowMismatch)fieldMismatchRows++}
      item.primary_key_overlap=overlap;item.source_ids_missing_in_target=missingInTarget;item.target_ids_missing_in_source=Math.max(0,targetByKey.size-overlap);item.field_mismatch_rows=fieldMismatchRows;item.shared_field_mismatches=fieldMismatches;
      result.tables.push(item);
    }
  } finally { await sqlite.close(); await pool.end(); }
  fs.writeFileSync(output,`${JSON.stringify(result,null,2)}\n`,{flag:'wx'});
  process.stdout.write(JSON.stringify({table_count:result.tables.length,sqlite_fk_violations:Object.values(result.sqlite_foreign_key_violations).reduce((a,b)=>a+b,0),report:output}));
}

if (require.main === module) main().catch(error=>{process.stderr.write(`${error.message}\n`);process.exitCode=1});
module.exports = { BUSINESS_TABLES, canonical, indexRowsByKey, main };
