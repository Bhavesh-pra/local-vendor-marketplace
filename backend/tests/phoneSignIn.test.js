const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { createAuthController } = require('../controllers/authController');
const { createAuthRoutes } = require('../routes/authRoutes');
const { createProfileRoutes } = require('../routes/profileRoutes');

test('customer password, verified phone, session refresh and one-time use', {
  skip: process.env.RUN_PHONE_AUTH_TEST !== 'true',
}, async t => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
  t.after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });
  const target = testConnection({
    url: process.env.PG_TEST_DATABASE_URL,
    projectRef: process.env.PG_TEST_PROJECT_REF,
    approved: process.env.PG_TEST_DATABASE_APPROVED,
  });
  const pool = new Pool({ ...target, max: 1 });

  const client = await pool.connect();
  t.after(() => { client.release(); return pool.end(); });
  const db = createPgAdapter({ connect: async () => ({
    query: client.query.bind(client), release() {},
  }) });
  // Restrict all fixture writes to this connection's temporary schema.
  for (const table of ['users','refresh_tokens','phone_challenges']) {
    await db.exec(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  const password = 'test-only-password';
  const email = 'otp-test@example.invalid';
  const phone = '+12025550138';
  await db.run("INSERT INTO users (user_id,username,email,password_hash,role,status) VALUES (1,'OTP test',?,?,'customer','active')", [email,await bcrypt.hash(password,4)]);
  let sent = 0;
  const provider = { configured: () => true, send: async to => {assert.equal(to,phone); return 'test-' + ++sent;},
    check: async (sid,code) => sid === 'test-' + sent && code === '482915' };
  const app = express();
  app.locals.database = db;
  app.use(express.json(), createAuthRoutes(createAuthController(db,provider)), createProfileRoutes(db));
  const post = (url,body,token) => {
    const call = request(app).post(url);
    if (token) call.set('Authorization','Bearer ' + token);
    return call.send(body);
  };
  await post('/login',{email,password:'wrong'}).expect(401);
  const passwordSession = (await post('/login',{email,password}).expect(200)).body;
  const token = passwordSession.jwtToken;
  await post('/me/phone/start',{phone}).expect(401);
  await post('/login/phone/start',{phone}).expect(200);
  assert.equal(sent,0);
  const link = (await post('/me/phone/start',{phone},token).expect(200)).body.challengeId;
  await post('/login/phone/verify',{challengeId:link,code:'482915'}).expect(400);
  await post('/me/phone/verify',{challengeId:link,code:'482915'},token).expect(200);
  const challengeId = (await post('/login/phone/start',{phone}).expect(200)).body.challengeId;
  const retry = await post('/login/phone/start',{phone}).expect(200);
  assert.equal(retry.body.challengeId,challengeId);
  assert.equal(sent,2);
  await post('/login/phone/verify',{challengeId,code:'111111'}).expect(400);
  const otp = (await post('/login/phone/verify',{challengeId,code:'482915'}).expect(200)).body;
  assert.equal(otp.userId,passwordSession.userId);
  assert.equal(otp.role,'customer');
  await post('/login/phone/verify',{challengeId,code:'482915'}).expect(400);
  const profile = await request(app).get('/me/profile').set('Authorization','Bearer ' + otp.jwtToken).expect(200);
  assert.equal(profile.body.email,email);
  await post('/refresh',{refreshToken:otp.refreshToken}).expect(200);
  await post('/login',{email,password}).expect(200);
  const next = (await post('/login/phone/start',{phone}).expect(200)).body;
  await db.run("UPDATE phone_challenges SET issued_at=now()-interval '11 minutes'");
  await post('/login/phone/verify',{...next,code:'482915'}).expect(400);
  const locked = (await post('/login/phone/start',{phone}).expect(200)).body;
  for (let attempt = 0; attempt < 5; attempt++) {
    await post('/login/phone/verify',{...locked,code:'111111'}).expect(400);
  }
  await post('/login/phone/verify',{...locked,code:'482915'}).expect(400);
});

test('SMS provider binds approval to the requested verification and rejects expired codes', async t => {
  const provider = require('../services/phoneVerification');
  const keys = ['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_VERIFY_SERVICE_SID'];
  const saved = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key,index) => {
    if (saved[index] === undefined) delete process.env[key];
    else process.env[key] = saved[index];
  }));
  keys.forEach(key => { process.env[key] = 'fixture'; });
  const results = [
    { sid: 'test', status: 'pending' },
    { sid: 'unrelated', status: 'approved' },
    { sid: 'test', status: 'pending' },
    { sid: 'test', status: 'approved' },
  ];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.method, 'POST');
    if (url.endsWith('/Verifications')) {
      assert.equal(options.body.get('Channel'), 'sms');
      assert.equal(options.body.get('To'), '+12025550138');
    } else {
      assert.ok(url.endsWith('/VerificationCheck'));
      assert.equal(options.body.get('To'), '+12025550138');
      assert.equal(options.body.get('Code'), '012345');
    }
    return results.length ? Response.json(results.shift()) : new Response(null,{status:404});
  });
  const sid = await provider.send('+12025550138');
  for (const expected of [false,false,true,false]) {
    assert.equal(await provider.check(sid,'012345','+12025550138'),expected);
  }
});
