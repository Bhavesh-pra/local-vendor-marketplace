const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initDb } = require('../db');
const { createAdminController } = require('../controllers/adminController');

test('admin product summaries do not multiply stock when products have multiple reviews', async (t) => {
  process.env.USE_POSTGRES = 'false';
  process.env.DATABASE_PATH = ':memory:';
  const db = await initDb();
  t.after(() => db.close());

  await db.exec(`
    INSERT INTO users(user_id,username,email,password_hash,role)
      VALUES(1,'Admin','admin@summary.test','unused','admin'),(2,'Supplier','supplier@summary.test','unused','supplier');
    INSERT INTO suppliers(supplier_id,user_id,supplier_name) VALUES(1,2,'Test Supplier');
  `);
  const category = await db.get("SELECT category_id FROM categories WHERE category_slug LIKE 'kirana-%' ORDER BY category_id LIMIT 1");
  await db.run(`INSERT INTO products(product_id,supplier_id,category_id,product_name,product_name_mr,sku,description,cost_price,selling_price,product_status)
    VALUES(9001,1,?,'TEST Rice','तांदूळ','TEST-RICE','Catalog fixture',10,15,'active')`, [category.category_id]);
  await db.run("INSERT INTO product_variants(variant_id,product_id,sku,is_default) VALUES(9001,9001,'TEST-RICE-1',1)");
  await db.run('INSERT INTO inventory(variant_id,supplier_id,available_stock,reorder_level,purchase_price) VALUES(9001,1,8,3,10)');
  await db.run(`INSERT INTO reviews(product_id,user_id,rating,title,comment,status) VALUES
    (9001,1,5,'Good','First review','approved'),(9001,2,4,'Nice','Second review','approved')`);

  let response;
  await createAdminController(db).getAllProducts({ role:'admin', userId:1, get:()=> 'api.test', protocol:'https' }, {
    json(value) { response=value; return this; },
    status() { return this; },
  });
  const product=response.find((row)=>Number(row.product_id)===9001);
  assert.ok(product);
  assert.equal(Number(product.stock),8);
  assert.equal(Number(product.reorder_level),3);
  assert.equal(Number(product.variants_count),1);
  assert.equal(Number(product.review_count),2);
  assert.equal(Number(product.average_rating),4.5);
  assert.equal(product.product_name_mr,'तांदूळ');
});
