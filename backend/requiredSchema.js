const REQUIRED_RUNTIME_TABLES = Object.freeze([
  'users',
  'platform_settings',
  'suppliers',
  'categories',
  'products',
  'product_variants',
  'product_attributes',
  'product_images',
  'product_media',
  'product_shipping',
  'product_warranty',
  'inventory',
  'inventory_movements',
  'cart',
  'cart_items',
  'pickup_slots',
  'orders',
  'order_items',
  'order_events',
  'order_requests',
  'return_policies',
  'returns',
  'return_events',
  'reviews',
  'review_images',
  'review_helpful_votes',
  'review_moderation_logs',
  'saved_items',
  'coupons',
  'coupon_categories',
  'coupon_products',
  'coupon_redemptions',
  'notifications',
  'expo_push_tokens',
  'purchase_orders',
  'purchase_order_items',
  'payments',
  'payment_events',
  'refunds',
  'refund_disbursements',
  'wallet_transactions',
  'financial_events',
  'store_customers',
  'udhari_entries',
  'udhari_audit_log',
  'udhari_requests',
  'udhari_payment_intents',
  'supplier_payouts',
  'razorpay_webhook_events',
  'api_metrics',
  'daily_api_metrics',
  'daily_event_metrics',
  'analytics_events',
  'schema_versions',
  'refresh_tokens',
  'phone_challenges',
  'google_challenges',
  'google_link_requests',
]);

const REQUIRED_POSTGRES_COLUMNS = Object.freeze({
  users: ['user_id', 'role', 'status', 'session_version', 'verified_phone_e164', 'phone_verified_at', 'google_subject', 'verified_email'],
  platform_settings: ['key', 'value'],
  products: ['product_id', 'product_name', 'slug', 'mrp', 'cost_price'],
  product_images: ['image_id', 'product_id', 'image_url'],
  product_media: ['media_id', 'product_id', 'media_type', 'file_path'],
  product_shipping: ['shipping_id', 'product_id'],
  product_warranty: ['warranty_id', 'product_id'],
  product_variants: ['variant_id', 'product_id'],
  inventory: ['variant_id', 'available_stock'],
  inventory_movements: ['movement_id', 'actor_user_id', 'movement_type', 'new_quantity'],
  cart: ['cart_id', 'user_id', 'status'],
  cart_items: ['cart_id', 'variant_id', 'quantity'],
  orders: ['order_id', 'user_id', 'status', 'total_amount', 'notes','pickup_time','pickup_date','pickup_history'],
  pickup_slots:['pickup_time','capacity','enabled'],
  delivery_areas:['fixed_fee','free_above'],
  order_items: ['order_id', 'variant_id', 'product_snapshot'],
  order_requests: ['request_id', 'order_id', 'user_id', 'status'],
  payments: ['payment_id', 'order_id', 'status'],
  payment_events: ['event_id', 'payment_id', 'new_state'],
  supplier_payouts: ['payout_id', 'supplier_id', 'order_id', 'status'],
  store_customers: ['store_customer_id', 'customer_name', 'phone'],
  udhari_entries: ['entry_id', 'store_customer_id', 'entry_type', 'amount'],
  udhari_payment_intents: ['intent_id', 'store_customer_id', 'user_id', 'amount', 'status'],
  reviews: ['review_id', 'product_id', 'user_id', 'status'],
  review_images: ['image_id', 'review_id', 'image_url'],
  schema_versions: ['version'],
});
const REQUIRED_MIGRATION_ID = '014_google_linking';
const schemaError = (code, message) => Object.assign(new Error(message), { code });
const getMissingRequiredTables = async (database) => {
  const rows = await database.all(
    'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? AND table_name = ANY(?)',
    ['public', [...REQUIRED_RUNTIME_TABLES]],
  );

  const found = new Set(rows.map(row => row.name));
  return REQUIRED_RUNTIME_TABLES.filter(name => !found.has(name));
};

const getMissingRequiredColumns = async (database) => {
  const requiredColumnsByTable = REQUIRED_POSTGRES_COLUMNS;
  const missingColumns = [];
  {
    const rows = await database.all(
      'SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = ? AND table_name = ANY(?)',
      ['public', Object.keys(requiredColumnsByTable)],
    );
    const foundByTable = new Map();
    for (const row of rows) {
      if (!foundByTable.has(row.table_name)) foundByTable.set(row.table_name, new Set());
      foundByTable.get(row.table_name).add(row.column_name);
    }
    for (const [table, columns] of Object.entries(requiredColumnsByTable)) {
      const found = foundByTable.get(table) || new Set();
      for (const column of columns) if (!found.has(column)) missingColumns.push(`${table}.${column}`);
    }
  }
  return missingColumns;
};

const assertRequiredSchema = async (database) => {
  const missingTables = await getMissingRequiredTables(database);
  if (missingTables.length) {
    throw schemaError('DATABASE_SCHEMA_MISSING_TABLES', `Required database tables are missing: ${missingTables.join(', ')}.`);
  }

  const missingColumns = await getMissingRequiredColumns(database);
  if (missingColumns.length) {
    throw schemaError('DATABASE_SCHEMA_MISSING_COLUMNS', `Required PostgreSQL columns are missing: ${missingColumns.join(', ')}.`);
  }

  let migration;
  try {
    migration = await database.get('SELECT id FROM app_schema_migrations WHERE id = ?', [REQUIRED_MIGRATION_ID]);
  } catch (error) {
    if (error?.code !== '42P01') throw error;
    throw schemaError('DATABASE_MIGRATION_REQUIRED', `Required database migration ${REQUIRED_MIGRATION_ID} is not recorded. Run the reviewed migration command before starting the application.`);
  }
  if (!migration) throw schemaError('DATABASE_MIGRATION_REQUIRED', `Required database migration ${REQUIRED_MIGRATION_ID} is not recorded. Run the reviewed migration command before starting the application.`);

  return true;
};

module.exports = { REQUIRED_RUNTIME_TABLES, REQUIRED_POSTGRES_COLUMNS, REQUIRED_MIGRATION_ID, getMissingRequiredTables, getMissingRequiredColumns, assertRequiredSchema };
