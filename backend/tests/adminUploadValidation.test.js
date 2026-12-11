const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { validateUploadedFile } = require('../middleware/security');
const { createAdminController } = require('../controllers/adminController');
const { createAdminRoutes } = require('../routes/adminRoutes');

test('admin upload responds with validation errors and enforces the base64-safe 6 MB file limit', async (t) => {
  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-admin-upload-tests-secret-32-bytes';
  t.after(() => {
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  const database = {
    get: async () => ({ user_id: 1, username: 'Admin', role: 'admin', status: 'active', session_version: 0 }),
  };
  const app = express();
  app.locals.database = database;
  app.use(express.json({ limit: '10mb' }));
  app.use(createAdminRoutes(createAdminController(database)));
  const token = `Bearer ${jwt.sign({ userId: 1, role: 'admin' }, process.env.JWT_SECRET)}`;

  const invalidPng = await request(app).post('/admin/upload').set('Authorization', token).send({
    fileName: 'invalid.png',
    fileData: Buffer.from([1, 2, 3]).toString('base64'),
  });
  assert.equal(invalidPng.status, 400);
  assert.match(invalidPng.headers['content-type'], /application\/json/);
  assert.match(invalidPng.body.message, /magic bytes mismatch/);

  const oversizedMp4 = Buffer.alloc(6 * 1024 * 1024 + 1);
  oversizedMp4.writeUInt32BE(12, 0);
  oversizedMp4.write('ftyp', 4, 'ascii');
  assert.throws(() => validateUploadedFile('large.mp4', oversizedMp4.toString('base64'), ['video'], 6 * 1024 * 1024),
    /File exceeds maximum size of 6MB/);
  const oversizedResponse = await request(app).post('/admin/upload').set('Authorization', token).send({
    fileName: 'large.mp4',
    fileData: oversizedMp4.toString('base64'),
  });
  assert.equal(oversizedResponse.status, 400);
  assert.match(oversizedResponse.headers['content-type'], /application\/json/);
  assert.match(oversizedResponse.body.message, /maximum size of 6MB/);
});
