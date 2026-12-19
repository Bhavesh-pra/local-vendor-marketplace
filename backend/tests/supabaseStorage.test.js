const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createStorageUploader } = require('../services/supabaseStorage');
const { normalizeImage } = require('../services/catalogImportService');
test('uploads allowlisted media to Supabase Storage without overwriting and return a public URL',async()=>{let call;const upload=createStorageUploader(()=>({from:bucket=>({upload:async(path,buffer,options)=>{call={bucket,path,buffer,options};return {error:null}},getPublicUrl:path=>({data:{publicUrl:`https://storage.test/${bucket}/${path}`}})})}));const bytes=Buffer.from('image');const result=await upload({bucket:'products',objectPath:'unique-file.jpg',buffer:bytes,contentType:'image/jpeg'});assert.equal(call.bucket,'products');assert.equal(call.options.upsert,false);assert.equal(call.buffer,bytes);assert.deepEqual(result,{path:'unique-file.jpg',publicUrl:'https://storage.test/products/unique-file.jpg'});});
test('storage uploader rejects unsupported buckets, unsafe paths and empty bodies',async()=>{const upload=createStorageUploader(()=>{throw new Error('must not initialize client')});await assert.rejects(upload({bucket:'other',objectPath:'a.jpg',buffer:Buffer.from('x')}),/Unsupported/);await assert.rejects(upload({bucket:'products',objectPath:'../a.jpg',buffer:Buffer.from('x')}),/Invalid media object path/);await assert.rejects(upload({bucket:'products',objectPath:'a.jpg',buffer:Buffer.alloc(0)}),/empty/)});
test('catalog imports reject local paths and external URLs as new media references',()=>{process.env.SUPABASE_URL='https://project-media.supabase.co';assert.throws(()=>normalizeImage('/uploads/products/item.jpg'),/uploaded to Supabase Storage/);assert.throws(()=>normalizeImage('https://images.example/item.jpg'),/public Supabase products bucket/);assert.equal(normalizeImage('https://project-media.supabase.co/storage/v1/object/public/products/item.jpg'),'https://project-media.supabase.co/storage/v1/object/public/products/item.jpg');});

test('readiness requires all public media buckets', async () => {
  const { checkStorageReady } = require('../services/supabaseStorage');
  const buckets = ['products', 'reviews', 'videos'].map(name => ({ name, public: true }));
  const check = data => checkStorageReady({ listBuckets: async () => ({ data }) });
  assert.equal(await check(buckets), true);
  await assert.rejects(check(buckets.slice(0, 1)), { code: 'STORAGE_UNAVAILABLE' });
  buckets[2].public = false;
  await assert.rejects(check(buckets), { code: 'STORAGE_UNAVAILABLE' });
});
