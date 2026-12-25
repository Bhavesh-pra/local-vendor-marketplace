const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, randomBytes } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createPgAdapter } = require('../pgAdapter');
const { createAuthRoutes } = require('../routes/authRoutes');
const { createAuthController } = require('../controllers/authController');
const { digest } = require('../services/googleIdentity');
const migration = require('../migrations/runtime/013_google_login');

test('Google web and Android sign-in with local PostgreSQL and simulated Google endpoints', async t => {
  const pg = new PGlite();
  t.after(() => pg.close());
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE TABLE users(user_id serial PRIMARY KEY, username text UNIQUE, email text UNIQUE,
      password_hash text NOT NULL, status text, role text, session_version int DEFAULT 0);
    CREATE TABLE refresh_tokens(id serial PRIMARY KEY, user_id int, token_hash text, ip_address text,
      user_agent text, expires_at timestamptz, last_used_at timestamptz, created_at timestamptz);`);
  await migration.up(pg);
  await pg.exec('ALTER TABLE users ADD COLUMN verified_phone_e164 text');
  await require('../migrations/runtime/010_phone_challenges').up(pg);
  await require('../migrations/runtime/014_google_linking').up(pg);
  const db = createPgAdapter({ connect: async () => ({ query: pg.query.bind(pg), release() {} }) });
  const env = {
    JWT_SECRET: randomBytes(32).toString('hex'), FRONTEND_URL: 'http://localhost:5173',
    GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'mock-secret',
    GOOGLE_REDIRECT_URI: 'http://localhost:3000/login/social/google',
  };
  const previous = { ...process.env };
  Object.assign(process.env, env);
  t.after(() => {
    for (const key of Object.keys(env)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  function newClient() {
    const app = express();
    app.locals.database = db;
    app.use(express.json(), createAuthRoutes(createAuthController(db, {configured:()=>true,send:async ()=>'mock',check:async (_,code)=>code==='123456'})));
    return request(app);
  }
  let api = newClient();
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let token, verifier;
  t.mock.method(global, 'fetch', async (url, options) => {
    if (String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
      return Response.json({ keys: [{ ...publicKey.export({format:'jwk'}), kid:'test' }] });
    }
    assert.equal(String(url), 'https://oauth2.googleapis.com/token');
    assert.equal(options.body.get('code_verifier'), verifier);
    assert.equal(options.body.get('redirect_uri'), env.GOOGLE_REDIRECT_URI);
    return Response.json({ id_token: token });
  });

  async function flow({ android = false, auth, claims = {}, cancel = false } = {}) {
    const base = auth ? '/me/google' : '/login/google';
    const headers = auth ? {Authorization: 'Bearer ' + auth} : {};
    const { body } = await api.post(base + '/start').set(headers).send({android}).expect(200);
    const url = new URL(body.url);
    assert.equal(url.origin, 'https://accounts.google.com');
    assert.equal(url.searchParams.get('code_challenge'), digest(body.proof));
    assert.equal(url.searchParams.get('scope'), 'openid email profile');
    assert.ok(!body.url.includes(env.GOOGLE_CLIENT_SECRET));
    verifier = body.proof;
    token = jwt.sign({
      aud: env.GOOGLE_CLIENT_ID, iss:'https://accounts.google.com', nonce:url.searchParams.get('nonce'),
      sub:'account-1', email:'CUSTOMER@example.org', email_verified:true, name:'Customer', ...claims,
    }, privateKey, { algorithm:'RS256', expiresIn: 300, keyid:'test' });
    const callback = () => api.get('/login/social/google').query({
      state: url.searchParams.get('state'), ...(cancel ? {error:'access_denied'} : {code:'mock-code'}),
    });
    const result = await callback().expect(303);
    const [target, ticket] = result.headers.location.split('?google=');
    assert.equal(target, (android ? 'hariomkirana://' : env.FRONTEND_URL + '/') + (auth ? 'profile' : 'login'));
    assert.match(ticket, /^[\w-]{43}$/);
    return {
      callback,
      finish: (proof = verifier, path = base) => api.post(path + '/finish').set(headers).send({proof,ticket}),
    };
  }

  await api.get('/login/google/status').expect(200,{enabled:true,linked:false});
  await api.get('/login/social/google?state=bogus').expect(400);
  const first = await flow();
  await first.callback().expect(400);
  await first.finish('x'.repeat(43)).expect(400);
  const { body } = await first.finish().expect(200);
  assert.equal(body.email,'customer@example.org');
  assert.equal(body.role,'customer');
  assert.ok(body.jwtToken && body.refreshToken);
  await first.finish().expect(400);
  const again = await flow({android:true,claims:{email:'changed@example.org'}});
  assert.equal((await again.finish().expect(200)).body.userId,body.userId);
  assert.equal((await db.all('SELECT * FROM users')).length,1);

  await db.run("UPDATE users SET google_subject=NULL");
  await (await flow()).finish().expect(409);
  await api.post('/me/google/start').expect(401);
  await (await flow({auth:body.jwtToken,claims:{email:'wrong@example.org'}})).finish().expect(409);
  const link = await flow({auth:body.jwtToken,android:true});
  await link.finish(verifier, '/login/google').expect(400);
  await link.finish().expect(200,{linked:true});
  await api.get('/me/google/status').set('Authorization','Bearer '+body.jwtToken).expect(200,{enabled:true,linked:true});
  await db.run("UPDATE users SET status='disabled'");
  await (await flow()).finish().expect(403);
  await db.run("UPDATE users SET status='active',role='admin'");
  await (await flow()).finish().expect(403);
  for (const claims of [{aud:'other'},{nonce:'other'},{email_verified:false}]) {
    await (await flow({claims})).finish().expect(400);
  }
  await (await flow({cancel:true})).finish().expect(400);
  const expired = await flow();
  await db.run("UPDATE google_challenges SET expires_at=now()-interval '1 minute'");
  await expired.finish().expect(400);

  // Fresh Express instance with independent request limits for linking cases.
  api = newClient();
  const password = 'test-password';
  const hash = await require('bcrypt').hash(password, 4);
  const add = async (email, verified = null, phone = null) => db.get(`
    INSERT INTO users(username,email,role,status,password_hash,verified_email,verified_phone_e164)
    VALUES (?,?,'customer','active',?,?,?) RETURNING user_id`, [email,email,hash,verified,phone]);
  const google = async (email, sub, extra={}, android=false) =>
    (await flow({claims:{email,sub,...extra},android})).finish();
  const gmail = 'verified@gmail.com';
  const owner = await add(gmail,gmail);
  const auto = await google('VERIFIED@gmail.com','verified-user');
  assert.equal(auto.body.userId,owner.user_id);
  assert.ok(auto.body.jwtToken);
  assert.equal((await google(gmail,'another')).status,409);
  const work = 'buyer@company.test';
  const staff = await add(work,work);
  assert.equal((await google(work,'workspace',{hd:'company.test'},true)).body.userId,staff.user_id);

  const legacy = 'old@gmail.com';
  const legacyUser = await add(legacy);
  const pending = await google(legacy,'legacy');
  assert.equal(pending.status,409);
  assert.equal(pending.body.code,'GOOGLE_VERIFY_ACCOUNT');
  assert.equal(pending.body.phoneAvailable,false);
  assert.ok(!pending.body.jwtToken);
  const verify = (email, googleLink, pw=password) => api.post('/login/').send({email,password:pw,googleLink});
  await verify(legacy,pending.body.googleLink,'wrong').expect(401);
  await verify(gmail,pending.body.googleLink).expect(409);
  const linked = await verify(legacy,pending.body.googleLink).expect(200);
  assert.equal(linked.body.userId,legacyUser.user_id);
  await verify(legacy,pending.body.googleLink).expect(409);
  assert.equal((await google(legacy,'legacy',{},true)).body.userId,legacyUser.user_id);
  const outside = 'user@example.net';
  const phone = '+919999999999';
  const other = await add(outside,outside,phone);
  const step = await google(outside,'third-party',{},true);
  assert.equal(step.body.phoneAvailable,true);
  const {body:{challengeId}} = await api.post('/login/phone/start').send({phone}).expect(200);
  const otp = code => api.post('/login/phone/verify').send({challengeId,code,googleLink:step.body.googleLink});
  await otp('000000').expect(400);
  assert.equal((await otp('123456').expect(200)).body.userId,other.user_id);
  assert.equal((await google(outside,'third-party')).body.userId,other.user_id);

  const stale = 'stale@gmail.com';
  await add(stale,'different@gmail.com');
  const ticket = await google(stale,'stale');
  assert.equal(ticket.body.code,'GOOGLE_VERIFY_ACCOUNT');
  await db.run("UPDATE google_link_requests SET expires_at=now()-interval '1 minute'");
  await verify(stale,ticket.body.googleLink).expect(409);
  await db.run("UPDATE users SET role='admin' WHERE email=?",[stale]);
  const denied = await google(stale,'stale');
  assert.equal(denied.status,409);
  assert.ok(!denied.body.googleLink);
  assert.equal((await db.get('SELECT google_subject FROM users WHERE email=?',[stale])).google_subject,null);
});
