const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createReviewController } = require('../controllers/reviewController');
const { createReviewRoutes } = require('../routes/reviewRoutes');

test('review media upload requires authentication and rejects invalid content before Storage', async t => {
  const previousJwtSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'isolated-review-upload-tests-secret-32-bytes';
  t.after(() => {
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  });

  const database = {
    get: async () => ({ user_id: 2, username: 'Customer', role: 'customer', status: 'active', session_version: 0 }),
  };
  const app = express();
  app.locals.database = database;
  app.use(express.json({ limit: '10mb' }));
  app.use(createReviewRoutes(createReviewController(database)));

  const unauthenticated = await request(app).post('/reviews/upload').send({ fileName: 'image.png', fileData: 'AQID' });
  assert.equal(unauthenticated.status, 401);

  const token = `Bearer ${jwt.sign({ userId: 2 }, process.env.JWT_SECRET)}`;
  const invalidImage = await request(app).post('/reviews/upload').set('Authorization', token).send({
    fileName: 'image.png',
    fileData: Buffer.from([1, 2, 3]).toString('base64'),
  });
  assert.equal(invalidImage.status, 400);
  assert.match(invalidImage.body.message, /magic bytes mismatch/);
});
