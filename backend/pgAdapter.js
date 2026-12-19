const { AsyncLocalStorage } = require('node:async_hooks');

/**
 * Converts SQLite-style '?' placeholders into PostgreSQL-style '$1, $2, ...'
 * ignoring '?' inside string literals or identifiers.
 */
function convertPlaceholders(sql) {
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let paramIndex = 1;
  let result = '';

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    if (char === "'" && !inDoubleQuote) {
      if (inSingleQuote && sql[i + 1] === "'") {
        result += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      result += char;
    } else if (char === '"' && !inSingleQuote) {
      inDoubleQuote = !inDoubleQuote;
      result += char;
    } else if (char === '?' && !inSingleQuote && !inDoubleQuote) {
      result += '$' + paramIndex++;
    } else {
      result += char;
    }
  }
  return result;
}

/**
 * Normalizes SQLite syntax to PostgreSQL compatibility:
 * - 'INSERT OR IGNORE INTO' -> 'INSERT INTO ... ON CONFLICT DO NOTHING'
 * - 'IFNULL(' -> 'COALESCE('
 */
function normalizeSql(sql) {
  let normalized = sql.trim();
  if (/^INSERT\s+OR\s+IGNORE\s+INTO/i.test(normalized)) {
    normalized = normalized.replace(/^INSERT\s+OR\s+IGNORE\s+INTO/i, 'INSERT INTO');
    if (!/ON\s+CONFLICT/i.test(normalized)) {
      normalized += ' ON CONFLICT DO NOTHING';
    }
  }
  normalized = normalized.replace(/\bIFNULL\s*\(/gi, 'COALESCE(');
  normalized = normalized.replace(/\bdatetime\s*\(\s*'now'\s*\)/gi, 'CURRENT_TIMESTAMP');
  return normalized;
}

const PRIMARY_KEYS = {
  "schema_versions": "id",
  "platform_settings": "key",
  "users": "user_id",
  "suppliers": "supplier_id",
  "categories": "category_id",
  "return_policies": "policy_id",
  "products": "product_id",
  "delivery_areas": "delivery_area_id",
  "delivery_discount_tiers": "tier_id",
  "delivery_run_slots": "delivery_run_id",
  "product_variants": "variant_id",
  "inventory": "inventory_id",
  "product_attributes": "attribute_id",
  "product_images": "image_id",
  "product_media": "media_id",
  "product_shipping": "shipping_id",
  "product_warranty": "warranty_id",
  "coupons": "coupon_id",
  "cart": "cart_id",
  "cart_items": "cart_item_id",
  "orders": "order_id",
  "order_items": "order_item_id",
  "order_events": "id",
  "order_requests": "request_id",
  "coupon_redemptions": "redemption_id",
  "returns": "return_id",
  "return_events": "event_id",
  "reviews": "review_id",
  "review_images": "image_id",
  "review_helpful_votes": "vote_id",
  "review_moderation_logs": "log_id",
  "saved_items": "id",
  "alerts": "alert_id",
  "inventory_movements": "movement_id",
  "purchase_orders": "po_id",
  "purchase_order_items": "po_item_id",
  "payments": "payment_id",
  "payment_events": "event_id",
  "refunds": "refund_id",
  "refund_disbursements": "id",
  "wallet_transactions": "id",
  "supplier_payouts": "payout_id",
  "store_customers": "store_customer_id",
  "udhari_requests": "request_id",
  "udhari_entries": "entry_id",
  "udhari_audit_log": "audit_id",
  "financial_events": "event_id",
  "notifications": "notification_id",
  "refresh_tokens": "id",
  "api_metrics": "id",
  "daily_api_metrics": "id",
  "daily_event_metrics": "id",
  "analytics_events": "id"
};

const isClientQueryTimeout = (error) => error?.message === 'Query read timeout';
const isConnectionError = (error) =>
  typeof error?.code === 'string' && (error.code.startsWith('08') || /^(ECONN|EPIPE|ETIMEDOUT)/.test(error.code));

const normalizePostgresError = (error) => {
  if (error?.code !== '57014' && !/timeout/i.test(error?.message || '')) return error;
  const timeout = new Error('PostgreSQL operation timed out.', { cause: error });
  timeout.name = 'DatabaseTimeoutError';
  timeout.code = 'DATABASE_TIMEOUT';
  timeout.status = 503;
  return timeout;
};

function createPgAdapter(pool) {
  const contexts = new AsyncLocalStorage();

  const acquireClient = async () => {
    try {
      return await pool.connect();
    } catch (error) {
      throw normalizePostgresError(error);
    }
  };

  const query = async (sql, params = [], options = {}) => {
    const context = contexts.getStore();
    if (/^BEGIN(?: TRANSACTION)?;?$/i.test(sql.trim())) {
      if (!context) throw new Error('Transactions require database.withContext(callback)');
      if (context.client) throw new Error('Nested transactions are not supported');
      const client = await acquireClient();
      context.client = client;
      try {
        return await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      } catch (error) {
        context.client = null;
        client.release(true);
        throw normalizePostgresError(error);
      }
    }
    if (/^(COMMIT|ROLLBACK);?$/i.test(sql.trim())) {
      if (!context?.client) {
        if (/^ROLLBACK/i.test(sql)) return { rows: [], rowCount: 0 };
        throw new Error('No active transaction');
      }
      const client = context.client;
      context.client = null;
      let result;
      try {
        result = await client.query(sql);
      } catch (error) {
        // A failed COMMIT has an uncertain outcome; a failed ROLLBACK may leave
        // transaction state behind. Never return either client to the pool.
        client.release(true);
        throw normalizePostgresError(error);
      }
      client.release();
      return result;
    }

    if (context?.client) {
      const client = context.client;
      try {
        return await clientQuery(client, sql, params, options);
      } catch (error) {
        if (isClientQueryTimeout(error) || isConnectionError(error)) {
          context.client = null;
          client.release(true);
        }
        throw normalizePostgresError(error);
      }
    }

    // Use an explicit checkout so a client-side query timeout or connection
    // failure can destroy that client instead of returning it to the pool.
    const client = await acquireClient();
    let destroyClient = false;
    try {
      return await clientQuery(client, sql, params, options);
    } catch (error) {
      destroyClient = isClientQueryTimeout(error) || isConnectionError(error);
      throw normalizePostgresError(error);
    } finally {
      client.release(destroyClient);
    }
  };
  const clientQuery = (client, sql, params, options) => options.queryTimeoutMs
    ? client.query({ text: sql, values: params, query_timeout: options.queryTimeoutMs })
    : client.query(sql, params);
  const prepare = (sql, params) => [convertPlaceholders(normalizeSql(sql)), Array.isArray(params) ? params : [params]];
  return {
    isPostgres: true,
    pool,
    withContext: async (callback) => {
      if (contexts.getStore()) return callback();
      return contexts.run({ client: null }, async () => {
        let callbackError;
        try { return await callback(); }
        catch (error) { callbackError = error; throw error; }
        finally {
          const context = contexts.getStore();
          if (context.client) {
            const client = context.client; context.client = null;
            try {
              await client.query('ROLLBACK');
            } catch (rollbackError) {
              client.release(true);
              const normalizedRollbackError = normalizePostgresError(rollbackError);
              if (callbackError) {
                const combined = new AggregateError(
                  [callbackError, normalizedRollbackError],
                  'Database operation failed and transaction rollback also failed.',
                  { cause: callbackError },
                );
                combined.code = 'DATABASE_TRANSACTION_CLEANUP_FAILED';
                combined.status = 500;
                throw combined;
              }
              throw normalizedRollbackError;
            }
            client.release();
          }
        }
      });
    },
    get: async (sql, params = [], options = {}) => (await query(...prepare(sql, params), options)).rows[0],
    all: async (sql, params = [], options = {}) => (await query(...prepare(sql, params), options)).rows || [],
    getWithTimeout: async (sql, params = [], queryTimeoutMs) =>
      (await query(...prepare(sql, params), { queryTimeoutMs })).rows[0],
    allWithTimeout: async (sql, params = [], queryTimeoutMs) =>
      (await query(...prepare(sql, params), { queryTimeoutMs })).rows || [],
    run: async (sql, params = []) => {
      let [queryText, queryParams] = prepare(sql, params);
      const insert = queryText.match(/^INSERT\s+INTO\s+"?(\w+)"?/i);
      const primaryKey = insert ? PRIMARY_KEYS[insert[1]] : null;
      if (insert && !/\bRETURNING\b/i.test(queryText) && primaryKey) {
        queryText = queryText.replace(/;\s*$/, '') + ` RETURNING "${primaryKey}"`;
      }
      const result = await query(queryText, queryParams);
      const row = result.rows?.[0];
      return { lastID: primaryKey ? (row?.[primaryKey] ?? null) : null, changes: result.rowCount || 0 };
    },
    exec: async (sql) => query(sql),
    close: async () => pool.end(),
  };
}
module.exports = { createPgAdapter, convertPlaceholders, normalizeSql, normalizePostgresError };
