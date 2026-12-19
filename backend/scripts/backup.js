throw new Error('Disabled: local SQLite data was retired. Use Supabase PostgreSQL tooling.');
const fs = require('fs');
const path = require('path');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');

async function backup() {
  if (process.env.USE_POSTGRES === 'true') throw new Error('SQLite backup cannot back up PostgreSQL. Use the managed PostgreSQL backup workflow.');
  const dbPath = process.env.DATABASE_PATH === ':memory:' ? null : (process.env.DATABASE_PATH ? path.resolve(__dirname, process.env.DATABASE_PATH) : path.join(__dirname, '../ecommerce.sqlite'));
  if (!dbPath) throw new Error('Cannot back up an in-memory database.');
  const backupDir = path.join(__dirname, '../backups');
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `backup-${timestamp}.sqlite`);

  try {
    const db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    });
    // VACUUM INTO is SQLite's built-in command to create a consistent backup of a live DB
    await db.run(`VACUUM INTO ?`, [backupPath]);
    await db.close();
    console.log(`Backup created successfully at: ${backupPath}`);
    return backupPath;
  } catch (err) {
    throw new Error(`Consistent SQLite backup failed; unsafe live file copy was not attempted: ${err.message}`);
  }
}

if (require.main === module) {
  backup();
}

module.exports = { backup };
