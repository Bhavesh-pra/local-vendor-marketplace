const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { createPgAdapter } = require('../pgAdapter');
const { testConnection } = require('./testConnection');
const { createAuthController } = require('../controllers/authController');
const { createAuthRoutes } = require('../routes/authRoutes');

const TEST_SECRET = 'password-change-tests-only-secret-long-enough';
const connectionString = process.env.PG_TEST_DATABASE_URL;
const projectRef = process.env.PG_TEST_PROJECT_REF;
const enabled = process.env.RUN_POSTGRES_INTEGRATION === 'true' && Boolean(connectionString && projectRef && process.env.PG_TEST_DATABASE_APPROVED === 'dedicated-non-production');

test('password changes verify the old password and revoke every existing session', { skip: !enabled }, async t => {
  const target = testConnection({
    url: connectionString,
    projectRef,
    approved: process.env.PG_TEST_DATABASE_APPROVED,
  });
  const pool = new Pool({
    ...target,
    max: 1,
    connectionTimeoutMillis: 3000,
    statement_timeout: 10_000,
    query_timeout: 11_000,
  });
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  t.after(async () => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
    await pool.end();
  });

  const db = createPgAdapter(pool);
  const oldPassword = 'Previous-Account-Password-26!';
  await db.exec(`
    CREATE TEMP TABLE users (
      user_id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      session_version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TEMP TABLE refresh_tokens (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      last_used_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
      revoked_at TIMESTAMPTZ
    );
  `);
  await db.run(
    'INSERT INTO users (user_id, username, email, password_hash, role, status) VALUES (?, ?, ?, ?, ?, ?)',
    [1, 'Store Admin', 'admin@example.test', await bcrypt.hash(oldPassword, 4), 'admin', 'active']
  );
  await db.run(
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [1, 'existing-token-hash', '2099-01-01T00:00:00.000Z']
  );

  const app = express();
  app.locals.database = db;
  app.use(express.json());
  app.use(createAuthRoutes(createAuthController(db)));
  const accessToken = jwt.sign({ userId: 1, sessionVersion: 0 }, TEST_SECRET);

  const wrongCurrent = await request(app)
    .post('/change-password/')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ currentPassword: 'incorrect password', newPassword: 'New-Strong-Password-2026!' });
  assert.equal(wrongCurrent.status, 403);
  assert.equal((await db.get('SELECT session_version FROM users WHERE user_id = 1')).session_version, 0);

  const weakNew = await request(app)
    .post('/change-password/')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ currentPassword: oldPassword, newPassword: 'short' });
  assert.equal(weakNew.status, 400);

  const reusedPassword = await request(app)
    .post('/change-password/')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ currentPassword: oldPassword, newPassword: oldPassword });
  assert.equal(reusedPassword.status, 400);

  const changed = await request(app)
    .post('/change-password/')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ currentPassword: oldPassword, newPassword: 'New-Strong-Password-2026!' });
  assert.equal(changed.status, 200);
  assert.equal((await db.get('SELECT session_version FROM users WHERE user_id = 1')).session_version, 1);
  assert.ok((await db.get('SELECT revoked_at FROM refresh_tokens WHERE token_hash = ?', ['existing-token-hash'])).revoked_at);

  const staleSession = await request(app)
    .post('/change-password/')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ currentPassword: oldPassword, newPassword: 'Another-Strong-Password-2026!' });
  assert.equal(staleSession.status, 401);

  const oldLogin = await request(app).post('/login/').send({ email: 'admin@example.test', password: oldPassword });
  assert.equal(oldLogin.status, 400);
  const newLogin = await request(app).post('/login/').send({ email: 'admin@example.test', password: 'New-Strong-Password-2026!' });
  assert.equal(newLogin.status, 200);
});
