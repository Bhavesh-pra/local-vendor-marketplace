const { createClient } = require('@supabase/supabase-js');

const BUCKETS = new Set(['products', 'reviews', 'videos']);
let client;

const createStorageUploader = getStorage => async ({ bucket, objectPath, buffer, contentType }) => {
  if (!BUCKETS.has(bucket)) throw new Error('Unsupported media bucket.');
  if (typeof objectPath !== 'string' || !/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(objectPath)) throw new Error('Invalid media object path.');
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error('Media content is empty.');
  const storage = getStorage();
  const { error } = await storage.from(bucket).upload(objectPath, buffer, { contentType, upsert: false, cacheControl: '31536000' });
  if (error) throw new Error('Supabase Storage upload failed.');
  const { data } = storage.from(bucket).getPublicUrl(objectPath);
  if (!data?.publicUrl) throw new Error('Supabase Storage did not return a media URL.');
  return { path: objectPath, publicUrl: data.publicUrl };
};

const getStorage = () => {
  if (client) return client.storage;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Supabase Storage is not configured.');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  return client.storage;
};

const checkStorageReady = async (storage = getStorage()) => {
  // Object listings can return an empty array even for a nonexistent bucket.
  const { data, error } = await storage.listBuckets();
  if (error || !Array.isArray(data) || [...BUCKETS].some(name =>
    !data.some(bucket => bucket.name === name && bucket.public === true))) {
    throw Object.assign(new Error('Supabase Storage readiness check failed.'), { code: 'STORAGE_UNAVAILABLE' });
  }
  return true;
};

module.exports = { BUCKETS, createStorageUploader, uploadMedia: createStorageUploader(getStorage), checkStorageReady };
