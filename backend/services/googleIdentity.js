const { createHash, randomBytes } = require('node:crypto');

const random = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');
let googleKeys;

function googleIdentity(env = process.env) {
  const { GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: client_secret, GOOGLE_REDIRECT_URI: redirect_uri } = env;
  const enabled = Boolean(client_id && client_secret && redirect_uri && env.FRONTEND_URL);

  function authorize(state, nonce, proof) {
    const params = new URLSearchParams({
      client_id, redirect_uri, state, nonce, response_type: 'code',
      scope: 'openid email profile', prompt: 'select_account',
      code_challenge_method: 'S256', code_challenge: digest(proof),
    });
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + params;
  }

  async function exchange(code, proof, nonce) {
    const result = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({
        code, client_id, client_secret, redirect_uri,
        code_verifier: proof, grant_type: 'authorization_code',
      }),
    });
    if (!result.ok) throw new Error('Google exchange failed');
    const { id_token } = await result.json();
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    googleKeys ??= createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
    const { payload } = await jwtVerify(id_token, googleKeys, {
      algorithms: ['RS256'], audience: client_id, issuer: ['https://accounts.google.com','accounts.google.com'],
      requiredClaims: ['sub','exp','iat','nonce'], maxTokenAge: '10m',
    });
    if (payload.nonce !== nonce || (payload.azp && payload.azp !== client_id)) {
      throw new Error('Google identity mismatch');
    }
    return payload;
  }

  return { enabled, authorize, exchange };
}

module.exports = { googleIdentity, random, digest };
