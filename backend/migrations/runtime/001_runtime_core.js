// Previously executed on every application start; now an explicit migration.
async function up(database) {
  await database.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0');
  await database.run('ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider TEXT');
  await database.run('ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_order_id TEXT');
  await database.run('ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_payment_id TEXT');
  await database.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_order_id ON payments(provider_order_id) WHERE provider_order_id IS NOT NULL');
  await database.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_payment_id ON payments(provider_payment_id) WHERE provider_payment_id IS NOT NULL');
  await database.run('CREATE TABLE IF NOT EXISTS razorpay_webhook_events (event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, processed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP)');
  await database.run('ALTER TABLE razorpay_webhook_events ENABLE ROW LEVEL SECURITY');
  await database.run('REVOKE ALL PRIVILEGES ON TABLE razorpay_webhook_events FROM PUBLIC, anon, authenticated');
}
module.exports = { id: '001_runtime_core', up };
