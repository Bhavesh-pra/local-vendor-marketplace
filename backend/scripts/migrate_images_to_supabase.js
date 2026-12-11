require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

async function migrateImagesToSupabase(dryRun = false) {
  console.log('=====================================================');
  console.log(`Product Images Migration to Supabase Storage ${dryRun ? '[DRY-RUN]' : ''}`);
  console.log('=====================================================');

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
  const uploadsDir = path.resolve(__dirname, '../uploads/products');

  if (!fs.existsSync(uploadsDir)) {
    console.log('Uploads directory does not exist:', uploadsDir);
    return { total: 0, uploaded: 0, failed: 0 };
  }

  const files = fs.readdirSync(uploadsDir);
  console.log(`Found ${files.length} image files in ${uploadsDir}`);

  let uploaded = 0;
  let alreadyExists = 0;
  let failed = 0;
  const errors = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const filePath = path.join(uploadsDir, file);
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) continue;

    const fileExt = path.extname(file).toLowerCase();
    let contentType = 'application/octet-stream';
    if (fileExt === '.svg') contentType = 'image/svg+xml';
    else if (fileExt === '.png') contentType = 'image/png';
    else if (fileExt === '.jpg' || fileExt === '.jpeg') contentType = 'image/jpeg';
    else if (fileExt === '.webp') contentType = 'image/webp';

    if (dryRun) {
      uploaded++;
      continue;
    }

    try {
      const fileBuffer = fs.readFileSync(filePath);
      const { data, error } = await supabase.storage
        .from('products')
        .upload(file, fileBuffer, {
          contentType,
          upsert: true
        });

      if (error) {
        errors.push({ file, error: error.message });
        failed++;
      } else {
        uploaded++;
      }
    } catch (err) {
      errors.push({ file, error: err.message });
      failed++;
    }

    if ((i + 1) % 50 === 0 || i === files.length - 1) {
      console.log(`Progress: ${i + 1}/${files.length} (Uploaded: ${uploaded}, Failed: ${failed})`);
    }
  }

  if (failed > 0) {
    console.error(`Migration stopped due to image upload failures: ${errors.length} errors.`);
    throw new Error(`Failed to upload ${failed} images to Supabase Storage`);
  }

  console.log(`Image migration completed successfully: ${uploaded} files processed.`);
  return { total: files.length, uploaded, failed, errors };
}

if (require.main === module) {
  const isDryRun = process.argv.includes('--dry-run');
  migrateImagesToSupabase(isDryRun).catch(err => {
    console.error('Image migration failed:', err.message);
    process.exit(1);
  });
}

module.exports = { migrateImagesToSupabase };
