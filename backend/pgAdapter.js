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
  "financial_events": "event_id",
  "notifications": "notification_id",
  "refresh_tokens": "id",
  "api_metrics": "id",
  "daily_api_metrics": "id",
  "daily_event_metrics": "id",
  "analytics_events": "id"
};

function createPgAdapter(pool) {
  const contexts = new AsyncLocalStorage();
  const query = async (sql, params = []) => {
    const context = contexts.getStore();
    if (/^BEGIN(?: TRANSACTION)?;?$/i.test(sql.trim())) {
      if (!context) throw new Error('Transactions require database.withContext(callback)');
      if (context.client) throw new Error('Nested transactions are not supported');
      context.client = await pool.connect();
      try {
        return await context.client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      } catch (error) {
        context.client.release(); context.client = null; throw error;
      }
    }
    if (/^(COMMIT|ROLLBACK);?$/i.test(sql.trim())) {
      if (!context?.client) {
        if (/^ROLLBACK/i.test(sql)) return { rows: [], rowCount: 0 };
        throw new Error('No active transaction');
      }
      const client = context.client;
      try { return await client.query(sql); }
      finally { context.client = null; client.release(); }
    }
    return (context?.client || pool).query(sql, params);
  };
  const prepare = (sql, params) => [convertPlaceholders(normalizeSql(sql)), Array.isArray(params) ? params : [params]];
  return {
    isPostgres: true,
    pool,
    withContext: async (callback) => {
      if (contexts.getStore()) return callback();
      return contexts.run({ client: null }, async () => {
        try { return await callback(); }
        finally {
          const context = contexts.getStore();
          if (context.client) {
            const client = context.client; context.client = null;
            try { await client.query('ROLLBACK'); } finally { client.release(); }
          }
        }
      });
    },
    get: async (sql, params = []) => (await query(...prepare(sql, params))).rows[0],
    all: async (sql, params = []) => (await query(...prepare(sql, params))).rows || [],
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
module.exports = { createPgAdapter, convertPlaceholders, normalizeSql };
