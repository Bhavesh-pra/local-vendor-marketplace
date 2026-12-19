import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMediaUrl } from './mediaUrl.mjs';

test('mobile resolves legacy API paths and preserves absolute Supabase URLs', () => {
  assert.equal(resolveMediaUrl('/uploads/products/a.jpg', 'https://api.example.test'), 'https://api.example.test/uploads/products/a.jpg');
  assert.equal(resolveMediaUrl('https://project.supabase.co/storage/v1/object/public/products/a.jpg', 'https://api.example.test'), 'https://project.supabase.co/storage/v1/object/public/products/a.jpg');
});

test('mobile media URL resolution rejects unsafe and empty values', () => {
  assert.equal(resolveMediaUrl('javascript:alert(1)', 'https://api.example.test'), undefined);
  assert.equal(resolveMediaUrl('', 'https://api.example.test'), undefined);
});
