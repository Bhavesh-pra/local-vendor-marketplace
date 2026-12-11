const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initDb } = require('../db');
const { createProductController } = require('../controllers/productController');

test('Kirana storefront excludes legacy catalog products and returns a matching count', async (t) => {
  process.env.USE_POSTGRES = 'false';
  process.env.DATABASE_PATH = ':memory:';
  const db = await initDb();
  t.after(() => db.close());

  await db.exec(`
    INSERT INTO users(user_id,username,email,password_hash,role)
      VALUES (1,'Admin','admin@catalog.test','unused','admin'),(2,'Supplier','supplier@catalog.test','unused','supplier');
    INSERT INTO suppliers(supplier_id,user_id,supplier_name) VALUES (1,2,'Test Supplier');
  `);
  const kirana = await db.get("SELECT category_id FROM categories WHERE category_slug LIKE 'kirana-%' ORDER BY category_id LIMIT 1");
  const legacyCategoryId = 100;
  await db.run('INSERT INTO categories(category_id,category_name,category_slug) VALUES(?,?,?)', [legacyCategoryId,'Legacy gadgets','legacy-gadgets']);

  await db.exec(`
    INSERT INTO products(product_id,supplier_id,category_id,product_name,description,cost_price,selling_price,product_status)
      VALUES (7001,1,${Number(kirana.category_id)},'TEST Rice','Grocery fixture',10,15,'active'),
             (7002,1,${legacyCategoryId},'TEST Phone','Legacy fixture',10,15,'active');
    INSERT INTO product_variants(variant_id,product_id,sku,is_default)
      VALUES (7001,7001,'TEST-RICE',1),(7002,7002,'TEST-PHONE',1);
    INSERT INTO inventory(variant_id,supplier_id,available_stock,purchase_price)
      VALUES (7001,1,5,10),(7002,1,5,10);
  `);

  let response;
  const res = { status() { return this; }, json(value) { response = value; return this; } };
  await createProductController(db).getProducts({ query: { storefront: 'kirana', limit: 50 } }, res);

  assert.deepEqual(response.items.map((item) => item.product_id), [7001]);
  assert.equal(Number(response.total_count), 1);

  await db.run("UPDATE products SET image_url='https://images.test/rice.jpg' WHERE product_id=7001");
  let categoryResponse;
  const categoryRes = { json(value) { categoryResponse = value; return this; } };
  await createProductController(db).getStoreCategories({ protocol: 'https', get: () => 'api.test' }, categoryRes);
  assert.equal(categoryResponse.find((category) => Number(category.category_id) === Number(kirana.category_id)).image_url, 'https://images.test/rice.jpg');
});

test('product recommendations preserve calculated inventory availability', async (t) => {
  process.env.USE_POSTGRES = 'false';
  process.env.DATABASE_PATH = ':memory:';
  const db = await initDb();
  t.after(() => db.close());

  await db.exec(`
    INSERT INTO users(user_id,username,email,password_hash,role)
      VALUES (1,'Admin','admin@recommendations.test','unused','admin'),(2,'Supplier','supplier@recommendations.test','unused','supplier');
    INSERT INTO suppliers(supplier_id,user_id,supplier_name) VALUES (1,2,'Test Supplier');
  `);
  const kirana = await db.get("SELECT category_id FROM categories WHERE category_slug LIKE 'kirana-%' ORDER BY category_id LIMIT 1");
  await db.run(`INSERT INTO products
    (product_id,supplier_id,category_id,product_name,description,cost_price,selling_price,sku,product_status)
    VALUES (7001,1,?,?, 'Target rice',10,15,'TEST-RICE','active'),
           (7003,1,?,?, 'Similar grocery',10,18,'TEST-SPICE','active')`,
  [Number(kirana.category_id),'Target rice',Number(kirana.category_id),'Similar spice']);
  await db.run('INSERT INTO product_variants(variant_id,product_id,sku,is_default) VALUES(7001,7001,?,1),(7003,7003,?,1)', ['TEST-RICE','TEST-SPICE']);
  await db.run('INSERT INTO inventory(variant_id,supplier_id,available_stock,purchase_price) VALUES(7001,1,5,10),(7003,1,9,10)');

  let response;
  const res = { status() { return this; }, json(value) { response = value; return this; } };
  await createProductController(db).getRecommendations({ params: { product_id: '7001' }, protocol: 'https', get: () => 'api.test' }, res);

  const recommended = response.similar_products.find((product) => Number(product.product_id) === 7003);
  assert.ok(recommended, 'expected the in-category fixture in the recommendation rail');
  assert.equal(Number(recommended.total_stock), 9);
  assert.equal(recommended.sku, 'TEST-SPICE');
});
