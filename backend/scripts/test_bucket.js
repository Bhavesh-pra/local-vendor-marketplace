require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');
const { requireNonProductionStorageTarget } = require('./nonProductionTarget');

async function testBucket() {
  const target = requireNonProductionStorageTarget({
    url: process.env.SUPABASE_TEST_URL,
    secretKey: process.env.SUPABASE_TEST_SECRET_KEY,
    projectRef: process.env.SUPABASE_TEST_PROJECT_REF,
    approved: process.env.SUPABASE_STORAGE_APPROVED,
  });
  const supabase = createClient(target.url, target.secretKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
  if (listErr) throw new Error('Unable to list buckets in the approved non-production project.');
  console.log('Current buckets:', buckets?.map(b => b.name));

  const bucketName = 'products';
  if (!buckets?.some(b => b.name === bucketName)) {
    if (!process.argv.includes('--confirm-create-test-bucket')) throw new Error('A missing bucket is never created automatically; rerun with --confirm-create-test-bucket after reviewing the non-production target.');
    const { data, error } = await supabase.storage.createBucket(bucketName, { public: true });
    if (error) throw new Error('Unable to create the products bucket in the approved non-production project.');
    console.log('Created products bucket:', Boolean(data));
  }
}

if (require.main === module) testBucket().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { testBucket };
