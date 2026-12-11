const SETTING_KEY = 'checkout_settings';

const DEFAULT_CHECKOUT_SETTINGS = Object.freeze({
  codEnabled: true,
  onlinePaymentsEnabled: false,
});

const normalizeSettings = (value) => ({
  codEnabled: value?.codEnabled !== false,
  onlinePaymentsEnabled: value?.onlinePaymentsEnabled === true,
});

async function getCheckoutSettings(database) {
  const row = await database.get('SELECT value FROM platform_settings WHERE key = ?', [SETTING_KEY]);
  if (!row) return { ...DEFAULT_CHECKOUT_SETTINGS };

  try {
    return normalizeSettings(JSON.parse(row.value));
  } catch {
    return { ...DEFAULT_CHECKOUT_SETTINGS };
  }
}

async function saveCheckoutSettings(database, input) {
  if (typeof input?.codEnabled !== 'boolean' || typeof input?.onlinePaymentsEnabled !== 'boolean') {
    const error = new Error('Choose whether cash and online payments are allowed.');
    error.status = 400;
    throw error;
  }

  const settings = normalizeSettings(input);
  await database.run(
    `INSERT INTO platform_settings (key, value, updated_at)
     VALUES (?, ?, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
    [SETTING_KEY, JSON.stringify(settings)]
  );
  return getCheckoutSettings(database);
}

function getAvailablePaymentMethods(settings, onlineGatewayConfigured) {
  const available = [];
  if (settings.codEnabled) available.push('COD');
  if (settings.onlinePaymentsEnabled && onlineGatewayConfigured) available.push('UPI', 'CARD');
  return available;
}

function isOnlineGatewayConfigured(env = process.env) {
  return env.RAZORPAY_ENABLED === 'true'
    && Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET);
}

module.exports = {
  DEFAULT_CHECKOUT_SETTINGS,
  getCheckoutSettings,
  saveCheckoutSettings,
  getAvailablePaymentMethods,
  isOnlineGatewayConfigured,
};
