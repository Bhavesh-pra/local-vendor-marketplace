const { randomUUID } = require('node:crypto');
const { completeGoogleLink, linkFailed } = require('./googleController');
const sms = require('../services/phoneVerification');

function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const digits = value.trim().replace(/[ ()-]/g, '');
  if (/^\d{10}$/.test(digits)) return '+91' + digits;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

function phoneHandlers(db, issueSession, provider = sms) {
  function endpoint(purpose, verifying) {
    const link = purpose === 'link';
    return async (req, res) => {
      const invalid = () => res.status(400).json({ error: 'Incorrect or expired code. Request a new code and try again.' });
      if (link && req.role !== 'customer') return res.sendStatus(403);
      if (!provider.configured()) return res.status(503).json({ error: 'SMS sign-in is unavailable. Please use email and password.' });
      try {
        if (!verifying) {
          const phone = normalizePhone(req.body?.phone);
          if (!phone) return res.status(400).json({ error: 'Enter a 10-digit Indian mobile number or include the country code.' });
          const id = randomUUID();
          const user = await db.get(`SELECT user_id FROM users WHERE status='active' AND role='customer' AND
            ${link ? 'user_id = ?' : 'verified_phone_e164 = ?'}`, [link ? req.userId : phone]);
          if (user) {
            const reserved = await db.get(`INSERT INTO phone_challenges (user_id,purpose,challenge_id,phone) VALUES (?,?,?,?)
              ON CONFLICT (user_id,purpose) DO UPDATE SET challenge_id=EXCLUDED.challenge_id,phone=EXCLUDED.phone,
                issued_at=now(),attempts=0,verification_sid=NULL
              WHERE phone_challenges.issued_at <= now()-interval '30 seconds' RETURNING user_id`, [user.user_id,purpose,id,phone]);
            if (reserved) {
              let sid;
              try {
                sid = await provider.send(phone);
              } catch (error) {
                await db.run('DELETE FROM phone_challenges WHERE challenge_id=?', [id]);
                throw error;
              }
              await db.run('UPDATE phone_challenges SET verification_sid=? WHERE challenge_id=?', [sid,id]);
            } else {
              const current = await db.get(`SELECT challenge_id FROM phone_challenges
                WHERE user_id=? AND purpose=? AND phone=? AND verification_sid IS NOT NULL`, [user.user_id,purpose,phone]);
              if (current) return res.json({ challengeId: current.challenge_id });
              return res.status(429).json({error:'Wait 30 seconds before requesting another code.'});
            }
          }
          return res.json({ challengeId: id });
        }
        const { challengeId, code } = req.body || {};
        if (typeof code !== 'string' || !/^\d{4,10}$/.test(code) || typeof challengeId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(challengeId)) return invalid();
        const challenge = await db.get(`UPDATE phone_challenges SET attempts=attempts+1
          WHERE challenge_id=? AND purpose=? AND verification_sid IS NOT NULL AND attempts<5
          AND issued_at>now()-interval '10 minutes' ${link ? 'AND user_id=?' : ''} RETURNING *`,
          link ? [challengeId,purpose,req.userId] : [challengeId,purpose]);
        if (!challenge || !await provider.check(challenge.verification_sid,code,challenge.phone)) return invalid();
        const claimed = await db.get('DELETE FROM phone_challenges WHERE challenge_id=? RETURNING user_id', [challengeId]);
        if (!claimed) return invalid();
        if (link) {
          const changed = await db.run(`UPDATE users SET verified_phone_e164=?,phone_verified_at=now()
            WHERE user_id=? AND role='customer' AND status='active'`, [challenge.phone,claimed.user_id]);
          if (!changed.changes) return invalid();
          return res.json({ message: 'Mobile number verified for sign-in.' });
        }
        const user = await db.get(`SELECT user_id,username,email,role,session_version FROM users
          WHERE user_id=? AND verified_phone_e164=? AND role='customer' AND status='active'`, [claimed.user_id,challenge.phone]);
        if (!user) return invalid();
        if (!await completeGoogleLink(db, req.body.googleLink, user)) return linkFailed(res);
        return res.json(await issueSession(req,user));
      } catch (error) {
        if (error.code === '23505') return res.status(409).json({error:'This number is already linked to an account.'});
        return res.status(503).json({error:'Phone verification is unavailable. Please try again later.'});
      }
    };
  }
  return { startPhoneLogin: endpoint('login',false), finishPhoneLogin: endpoint('login',true),
    startPhoneLink: endpoint('link',false), finishPhoneLink: endpoint('link',true) };
}
module.exports = { phoneHandlers };
