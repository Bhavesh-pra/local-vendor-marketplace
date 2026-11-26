const { AsyncLocalStorage } = require('node:async_hooks');

// A SQLite connection has one transaction state. Serialize controller contexts
// and outside queries so unrelated requests cannot join another request's transaction.
function attachSqliteScope(db) {
  const contexts = new AsyncLocalStorage();
  let tail = Promise.resolve();
  const raw = Object.fromEntries(['run', 'get', 'all', 'exec'].map(name => [name, db[name].bind(db)]));
  db.withContext = async callback => {
    if (contexts.getStore()) return callback();
    const previous = tail;
    let release;
    tail = new Promise(resolve => { release = resolve; });
    await previous;
    return contexts.run({ transaction: false }, async () => {
      try { return await callback(); }
      finally {
        try { if (contexts.getStore().transaction) await raw.run('ROLLBACK'); }
        finally { release(); }
      }
    });
  };
  for (const name of Object.keys(raw)) {
    db[name] = async (sql, ...args) => {
      const begin = /^BEGIN(?: TRANSACTION)?;?$/i.test(sql.trim());
      if (begin && !contexts.getStore()) throw new Error('Transactions require database.withContext(callback)');
      return db.withContext(async () => {
        const result = await raw[name](sql, ...args);
        if (begin) contexts.getStore().transaction = true;
        if (/^(COMMIT|ROLLBACK);?$/i.test(sql.trim())) contexts.getStore().transaction = false;
        return result;
      });
    };
  }
  return db;
}

module.exports = { attachSqliteScope };
