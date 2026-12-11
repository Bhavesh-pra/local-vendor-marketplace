require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

async function testBucket() {
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
  const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
  console.log('Current buckets:', buckets?.map(b => b.name), listErr);

  const bucketName = 'products';
  if (!buckets?.some(b => b.name === bucketName)) {
    const { data, error } = await supabase.storage.createBucket(bucketName, { public: true });
    console.log('Created bucket result:', data, error);
  }
}

testBucket().catch(console.error);
