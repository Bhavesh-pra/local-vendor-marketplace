const bcrypt = require('bcrypt');
const { googleIdentity, random, digest } = require('../services/googleIdentity');

const valid = value => typeof value === 'string' && /^[\w-]{43}$/.test(value);
const fields = 'user_id, username, email, role, status, session_version';
const retry = res => res.status(400).json({ error: 'Google sign-in expired or was cancelled. Please try again.' });

// Only called after a successful password or verified-phone challenge. The
// opaque request binds the signed Google identity to one customer and email.
async function completeGoogleLink(db, token, user) {
  if (token === undefined) return true;
  if (!valid(token) || user.role !== 'customer') return false;
  try {
    const linked = await db.get(`WITH pending AS (
      DELETE FROM google_link_requests
      WHERE token_hash=? AND user_id=? AND session_version=? AND expires_at>now()
      RETURNING *
    )
    UPDATE users u SET google_subject=p.google_subject,
      verified_email=CASE WHEN p.authoritative THEN p.email ELSE u.verified_email END
    FROM pending p WHERE u.user_id=p.user_id AND u.session_version=p.session_version
      AND lower(u.email)=p.email AND u.google_subject IS NULL
      AND u.role='customer' AND u.status='active'
    RETURNING u.user_id`, [digest(token), user.user_id, user.session_version || 0]);
    return Boolean(linked);
  } catch (err) {
    if (err.code === '23505') return false;
    throw err;
  }
}

function googleHandlers(db, issueSession, phoneProvider, env = process.env, google = googleIdentity(env)) {
  function endpoint(handler) {
    return async (req, res) => {
      res.set('Cache-Control', 'no-store');
      if (!google.enabled) return res.status(503).json({ error: 'Google sign-in is unavailable.' });
      if (req.userId && req.role !== 'customer') return res.sendStatus(403);
      return handler(req, res);
    };
  }

  return {
    async googleStatus(req, res) {
      res.set('Cache-Control', 'no-store');
      const linked = google.enabled && req.userId && await db.get(
        'SELECT user_id FROM users WHERE user_id=? AND google_subject IS NOT NULL', [req.userId]);
      res.json({ enabled: google.enabled, linked: Boolean(linked) });
    },

    googleStart: endpoint(async (req, res) => {
      const state = random(), proof = random(), nonce = random();
      await db.run('DELETE FROM google_challenges WHERE expires_at <= now()');
      await db.run(`INSERT INTO google_challenges (state_hash, proof_hash, nonce, android, link_user_id)
        VALUES (?,?,?,?,?)`, [digest(state), digest(proof), nonce, req.body?.android === true, req.userId ?? null]);
      res.json({ url: google.authorize(state, nonce, proof), proof });
    }),

    // The callback can run on a different server instance. Only the initiating
    // tab/app has the verifier needed to redeem this short-lived ticket.
    googleCallback: endpoint(async (req, res) => {
      const { state, code, error } = req.query;
      if (!valid(state)) return retry(res);
      const ticket = random();
      const row = await db.get(`UPDATE google_challenges SET ticket_hash=?, auth_code=?,
        expires_at=now()+interval '2 minutes' WHERE state_hash=? AND ticket_hash IS NULL
        AND expires_at>now() RETURNING android, link_user_id`,
        [digest(ticket), !error && typeof code === 'string' && code.length <= 4096 ? code : null, digest(state)]);
      if (!row) return retry(res);
      const base = row.android ? 'hariomkirana://' : env.FRONTEND_URL + '/';
      const path = row.link_user_id ? 'profile' : 'login';
      res.set('Referrer-Policy','no-referrer').redirect(303, base + path + '?google=' + ticket);
    }),

    googleFinish: endpoint(async (req, res) => {
      const { ticket, proof } = req.body || {};
      if (!valid(ticket) || !valid(proof)) return retry(res);
      const row = await db.get(`DELETE FROM google_challenges WHERE ticket_hash=? AND proof_hash=?
        AND link_user_id IS NOT DISTINCT FROM ? AND expires_at>now() RETURNING nonce, auth_code`,
        [digest(ticket), digest(proof), req.userId ?? null]);
      if (!row?.auth_code) return retry(res);
      let claims;
      try {
        claims = await google.exchange(row.auth_code, proof, row.nonce);
      } catch {
        return res.status(400).json({error: 'Could not verify Google sign-in. Please try again.'});
      }
      const { sub, email_verified } = claims;
      const email = typeof claims.email === 'string' && claims.email.trim().toLowerCase();
      if (typeof sub !== 'string' || !sub || email_verified !== true || !email || !/^[^\s@]+@[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Choose a Google account with a verified email.' });
      }

      const authoritative = email.endsWith('@gmail.com') ||
        (typeof claims.hd === 'string' && Boolean(claims.hd.trim()));
      const verifiedEmail = authoritative ? email : null;
      if (req.userId) {
        // Linking requires the same authenticated customer at both ends.
        try {
          const linked = await db.get(`UPDATE users SET google_subject=?, verified_email=COALESCE(?,verified_email) WHERE user_id=? AND lower(email)=?
            AND google_subject IS NULL AND status='active' AND role='customer' RETURNING user_id`,
            [sub, verifiedEmail, req.userId, email]);
          if (linked) return res.json({ linked: true });
        } catch (error) {
          if (error.code !== '23505') throw error;
        }
        return res.status(409).json({ error: 'Use an unlinked Google account matching your profile email.' });
      }

      // Returning users always follow Google's stable subject, even if their email changed.
      let user = await db.get(`SELECT ${fields} FROM users WHERE google_subject=?`, [sub]);
      const conflict = () => res.status(409).json({
        error: 'Cannot link this Google account. Use your existing sign-in method.',
      });
      if (!user) {
        const matches = await db.all(`SELECT ${fields}, google_subject, verified_email, verified_phone_e164
          FROM users WHERE lower(email)=? LIMIT 2`, [email]);
        const [existing] = matches;
        if (matches.length > 1 || (existing && (existing.role !== 'customer' ||
            existing.status !== 'active' || existing.google_subject !== null))) return conflict();

        if (existing && (!authoritative || existing.verified_email !== email)) {
          const token = random();
          await db.run('DELETE FROM google_link_requests WHERE expires_at<=now()');
          await db.run(`INSERT INTO google_link_requests
            (token_hash,user_id,session_version,email,google_subject,authoritative)
            VALUES (?,?,?,?,?,?)`, [digest(token), existing.user_id, existing.session_version || 0,
            email, sub, authoritative]);
          return res.status(409).json({
            code: 'GOOGLE_VERIFY_ACCOUNT', googleLink: token, email,
            phoneAvailable: Boolean(existing.verified_phone_e164 && phoneProvider.configured()),
            error: 'Confirm your existing account once to link Google. On older apps, sign in and link Google in Profile.',
          });
        }

        if (existing) {
          try {
            user = await db.get(`UPDATE users SET google_subject=?
              WHERE user_id=? AND lower(email)=? AND verified_email=? AND google_subject IS NULL
                AND role='customer' AND status='active' AND session_version=?
              RETURNING ${fields}`, [sub, existing.user_id, email, email, existing.session_version]);
          } catch (error) {
            if (error.code !== '23505') throw error;
            return conflict();
          }
        } else {
          const username = (claims.name || email.split('@')[0]).trim().slice(0, 30) + '-' + random().slice(0, 8);
          const passwordHash = await bcrypt.hash(random(), 10);
          user = await db.get(`INSERT INTO users (username,email,password_hash,role,status,google_subject,verified_email)
            SELECT ?,?,?,'customer','active',?,? WHERE NOT EXISTS (SELECT 1 FROM users WHERE lower(email)=?)
            ON CONFLICT DO NOTHING RETURNING ${fields}`, [username,email,passwordHash,sub,verifiedEmail,email]);
        }
        if (!user) return conflict();
      }
      if (user.status !== 'active' || user.role !== 'customer') return res.status(403).json({
        error: 'Google sign-in is available only for active customer accounts.',
      });
      res.json(await issueSession(req, user));
    }),
  };
}

const linkFailed = res => res.status(409).json({
  code: 'GOOGLE_LINK_INVALID', error: 'Could not confirm this account. Start Google sign-in again.',
});

module.exports = { googleHandlers, completeGoogleLink, linkFailed };
