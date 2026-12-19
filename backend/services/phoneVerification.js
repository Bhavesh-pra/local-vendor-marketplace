function configured() {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
}

async function verifyRequest(resource, fields) {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID } = process.env;
  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  const response = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(TWILIO_VERIFY_SERVICE_SID)}/${resource}`, {
    method: 'POST', headers: { Authorization: `Basic ${auth}` },
    body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    console.warn('SMS_PROVIDER_ERROR', resource, response.status, Number(failure.code) || 'unknown');
    if (resource === 'VerificationCheck' && [400, 404, 429].includes(response.status)) return {};
    throw new Error('SMS verification service unavailable');
  }
  return response.json();
}

module.exports = {
  configured,
  async send(phone) {
    const data = await verifyRequest('Verifications', { To: phone, Channel: 'sms' });
    if (!data.sid || data.status !== 'pending') throw new Error('SMS verification unavailable');
    return data.sid;
  },
  async check(sid, code, phone) {
    const data = await verifyRequest('VerificationCheck', { To: phone, Code: code });
    return data.sid === sid && data.status === 'approved';
  },
};
