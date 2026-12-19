import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveMediaUrl } from './mediaUrl.js';

test('media URLs preserve absolute Storage URLs and resolve legacy API paths', () => {
  assert.equal(resolveMediaUrl('https://project.supabase.co/storage/v1/object/public/reviews/a.jpg', 'https://api.example.test'), 'https://project.supabase.co/storage/v1/object/public/reviews/a.jpg');
  assert.equal(resolveMediaUrl('https://project.supabase.co/image.jpg', '/api'), 'https://project.supabase.co/image.jpg');
  assert.equal(resolveMediaUrl('/uploads/reviews/a.jpg', 'https://api.example.test'), 'https://api.example.test/uploads/reviews/a.jpg');
});

test('media URL resolver preserves image previews and rejects unsafe schemes', () => {
  assert.equal(resolveMediaUrl('data:image/png;base64,abc'), 'data:image/png;base64,abc');
  assert.equal(resolveMediaUrl('javascript:alert(1)', 'https://api.example.test'), '');
  assert.equal(resolveMediaUrl('', 'https://api.example.test'), '');
});
