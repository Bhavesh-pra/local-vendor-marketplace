require('dotenv').config({ quiet: true });
const apply = process.argv.includes('--apply');
if (apply) {
  throw new Error('Demo catalog writes are disabled because this legacy utility creates local /uploads references. Use the reviewed Supabase Storage staging workflow before inserting demo media.');
}
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const tls = require('../securityConfig').postgresTlsOptions();
const { requireNonProductionPostgresTarget } = require('./nonProductionTarget');
const databaseUrl = requireNonProductionPostgresTarget({
  url: process.env.PG_DEMO_DATABASE_URL,
  projectRef: process.env.PG_DEMO_PROJECT_REF,
  approved: process.env.PG_DEMO_APPROVED,
});
const catalogPath = path.join(__dirname, '../../docs/product/grocery-demo-catalog-addition.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const imageDir = path.join(__dirname, '../uploads/products/grocery-demo');
const pool = new Pool({ connectionString: databaseUrl, ssl: tls });

function slugify(value) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function run() {
  if (!Array.isArray(catalog.products) || catalog.products.length !== 15) {
    throw new Error('Catalog addition must contain exactly 15 products.');
  }
  const missingImages = catalog.products.map((item) => item.image).filter((name) => !fs.existsSync(path.join(imageDir, name)));
  if (apply && missingImages.length) throw new Error(`Missing product images: ${missingImages.join(', ')}`);

  const db = await pool.connect();
  try {
    const current = await db.query(`SELECT
      COUNT(*) FILTER (WHERE sku LIKE 'DEMO-GROCERY-%')::int AS demo_products,
      MAX(product_id) AS max_product_id,
      (SELECT MAX(variant_id) FROM product_variants) AS max_variant_id
      FROM products`);
    const stats = current.rows[0];
    const existing = await db.query("SELECT product_id, sku FROM products WHERE sku LIKE 'DEMO-GROCERY-%' ORDER BY product_id");
    if (existing.rows.some((row) => row.product_id < 10001 || row.product_id > 10030 || row.sku !== `DEMO-GROCERY-${row.product_id}`)) {
      throw new Error('Existing demo catalog IDs/SKUs do not match the expected range; refusing to insert.');
    }
    for (let index = 0; index < catalog.products.length; index++) {
      const expectedId = 10016 + index;
      const row = await db.query('SELECT product_id, sku FROM products WHERE product_id = $1 OR sku = $2', [expectedId, `DEMO-GROCERY-${expectedId}`]);
      if (row.rows.length > 1 || row.rows.some((item) => item.product_id !== expectedId || item.sku !== `DEMO-GROCERY-${expectedId}`)) {
        throw new Error(`Product ID/SKU conflict detected for ${expectedId}.`);
      }
    }

    console.log(JSON.stringify({
      mode: apply ? 'apply' : 'dry-run',
      existingDemoProducts: Number(stats.demo_products),
      productsToAdd: catalog.products.length - existing.rows.filter((row) => row.product_id >= 10016).length,
      firstProductId: 10016,
      lastProductId: 10030,
      nextVariantId: Number(stats.max_variant_id || 20030) + 1,
      newCategories: [...new Set(catalog.products.map((item) => item.category))],
      missingImages,
    }, null, 2));
    if (!apply) return;

    let inTransaction = false;
    await db.query('BEGIN');
    inTransaction = true;
    await db.query('LOCK TABLE categories, products, product_variants, inventory IN SHARE ROW EXCLUSIVE MODE');
    const userCountBefore = await db.query('SELECT COUNT(*)::int AS count FROM users');

    const categoryIds = new Map();
    for (const name of [...new Set(catalog.products.map((item) => item.category))]) {
      const slug = `kirana-${slugify(name)}`;
      let result = await db.query('SELECT category_id FROM categories WHERE category_slug = $1', [slug]);
      if (!result.rowCount) {
        const next = await db.query('SELECT COALESCE(MAX(category_id), 0) + 1 AS id FROM categories');
        result = await db.query(
          'INSERT INTO categories(category_id, category_name, category_slug) VALUES($1, $2, $3) RETURNING category_id',
          [Number(next.rows[0].id), name, slug]
        );
      }
      categoryIds.set(name, Number(result.rows[0].category_id));
    }

    let nextVariantId = Number(stats.max_variant_id || 20030) + 1;
    for (let index = 0; index < catalog.products.length; index++) {
      const item = catalog.products[index];
      const productId = 10016 + index;
      const sku = `DEMO-GROCERY-${productId}`;
      const found = await db.query('SELECT product_id FROM products WHERE sku = $1', [sku]);
      if (found.rowCount) continue;

      const firstPack = item.packs[0];
      const packParts = firstPack.match(/^([0-9.]+)\s*(.*)$/);
      if (!packParts || item.packs.length < 2 || item.packs.length !== item.demo_prices.length || item.packs.length !== item.demo_stock.length) {
        throw new Error(`Invalid pack/price/stock definition for ${item.name}.`);
      }
      const imageUrl = `/uploads/products/grocery-demo/${item.image}`;
      const description = `${item.name}. ${catalog.notice}`;
      await db.query(`INSERT INTO products
        (product_id, supplier_id, category_id, product_name, product_name_mr, description,
         short_description, sku, cost_price, selling_price, image_url, size_or_quantity,
         product_status, slug, pack_size, pack_unit)
        VALUES($1, 1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, 'active', $11, $12, $13)`, [
        productId, categoryIds.get(item.category), item.name, item.name_mr, description,
        catalog.notice, sku, item.demo_prices[0], imageUrl, firstPack,
        `${slugify(item.name)}-${productId}`, packParts[1], packParts[2].trim(),
      ]);

      for (let packIndex = 0; packIndex < item.packs.length; packIndex++) {
        const variantId = nextVariantId++;
        await db.query(`INSERT INTO product_variants
          (variant_id, product_id, sku, size, price_override, is_default)
          VALUES($1, $2, $3, $4, $5, $6)`, [
          variantId, productId, `${sku}-${packIndex}`, item.packs[packIndex], item.demo_prices[packIndex], packIndex === 0 ? 1 : 0,
        ]);
        await db.query(`INSERT INTO inventory
          (inventory_id, variant_id, supplier_id, available_stock, purchase_price)
          VALUES($1, $2, 1, $3, 0)`, [variantId, variantId, item.demo_stock[packIndex]]);
      }
    }

    const result = await db.query(`SELECT COUNT(*)::int AS count FROM products WHERE sku LIKE 'DEMO-GROCERY-%'`);
    const userCountAfter = await db.query('SELECT COUNT(*)::int AS count FROM users');
    if (result.rows[0].count !== 30 || userCountBefore.rows[0].count !== userCountAfter.rows[0].count) {
      throw new Error('Post-insert catalog or user-preservation check failed.');
    }
    for (const table of ['products', 'product_variants', 'inventory', 'categories']) {
      await db.query(`SELECT setval(pg_get_serial_sequence($1, $2), (SELECT COALESCE(MAX(${table === 'products' ? 'product_id' : table === 'product_variants' ? 'variant_id' : table === 'inventory' ? 'inventory_id' : 'category_id'}), 1) FROM ${table}), true)`, [table, table === 'products' ? 'product_id' : table === 'product_variants' ? 'variant_id' : table === 'inventory' ? 'inventory_id' : 'category_id']);
    }
    await db.query('COMMIT');
    inTransaction = false;
    console.log(JSON.stringify({
      finalDemoProducts: result.rows[0].count,
      usersBefore: userCountBefore.rows[0].count,
      usersAfter: userCountAfter.rows[0].count,
    }, null, 2));
  } catch (error) {
    if (inTransaction) await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => pool.end());
