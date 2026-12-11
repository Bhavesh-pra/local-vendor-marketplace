const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { open } = require('sqlite');
const sqlite3 = require('sqlite3');
const { createAuthController } = require('../controllers/authController');
const { createAuthRoutes } = require('../routes/authRoutes');

const TEST_SECRET = 'password-change-tests-only-secret-long-enough';

test('password changes verify the old password and revoke every existing session', async t => {
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = TEST_SECRET;
  t.after(() => {
    if (oldSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = oldSecret;
  });

  const db = await open({ filename: ':memory:', driver: sqlite3.Database });
  t.after(() => db.close());
  const oldPassword = 'Previous-Account-Password-26!';
  await db.exec(`
    CREATE TABLE users (
      user_id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      session_version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      last_used_at TEXT,
      created_at TEXT,
      revoked_at TEXT
    );
  `);
  await db.run(
    'INSERT INTO users (user_id, username, email, password_hash, role, status) VALUES (1, ?, ?, ?, ?, ?)',
    ['Store Admin', 'admin@example.test', await bcrypt.hash(oldPassword, 4), 'admin', 'active']
  );
  await db.run(
    "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (1, 'existing-token-hash', '2099-01-01T00:00:00.000Z')"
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
