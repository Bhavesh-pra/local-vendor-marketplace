// Explicitly destructive maintenance command; never run at server startup.
require('dotenv').config({quiet:true});
const {Pool}=require('pg');
const catalog=require('../../docs/product/grocery-demo-catalog.json');
const {requireNonProductionPostgresTarget}=require('./nonProductionTarget');
if(!process.argv.includes('--confirm-reset')||!process.argv.includes('--confirm-non-production-demo-reset')) throw Error('Requires --confirm-reset and --confirm-non-production-demo-reset for a dedicated non-production database.');
const target=requireNonProductionPostgresTarget({url:process.env.PG_DEMO_DATABASE_URL,projectRef:process.env.PG_DEMO_PROJECT_REF,approved:process.env.PG_DEMO_APPROVED});
const pool=new Pool({connectionString:target,ssl:require('../securityConfig').postgresTlsOptions()});
const tables=['udhari_audit_log','udhari_payment_intents','udhari_entries','udhari_requests','store_customers','expo_push_tokens','coupon_redemptions','coupon_products','coupon_categories','cart_items','cart','review_images','review_helpful_votes','review_moderation_logs','reviews','return_events','returns','refund_disbursements','refunds','payment_events','payments','wallet_transactions','supplier_payouts','financial_events','order_events','order_requests','order_items','orders','purchase_order_items','purchase_orders','saved_items','alerts','inventory_movements','inventory','product_attributes','product_images','product_media','product_shipping','product_warranty','product_variants','products','suppliers','categories','notifications','analytics_events','daily_event_metrics'];
(async()=>{
 const db=await pool.connect();
 try {
  await db.query('BEGIN');
  await db.query('LOCK TABLE users IN ACCESS EXCLUSIVE MODE');
  const admins=(await db.query("SELECT user_id FROM users WHERE role='admin' ORDER BY user_id")).rows;
  if(!admins.length) throw Error('No administrator found; reset refused');
  console.log('Before',(await db.query("SELECT (SELECT count(*) FROM users WHERE role<>'admin') AS non_admins,(SELECT count(*) FROM products) AS products")).rows);
  await db.query('TRUNCATE TABLE '+tables.map(t=>'"'+t+'"').join(', '));
  await db.query("DELETE FROM users WHERE role <> 'admin'");
  const after=(await db.query("SELECT user_id FROM users ORDER BY user_id")).rows;
  if(JSON.stringify(admins)!==JSON.stringify(after))throw Error('Administrator preservation check failed');
  await db.query("INSERT INTO suppliers(supplier_id,supplier_name) VALUES(1,'Demo catalog — not a trading supplier')");
  const categories=[...new Set(catalog.products.map(p=>p.category))];
  for(let i=0;i<categories.length;i++)await db.query('INSERT INTO categories(category_id,category_name,category_slug) VALUES($1,$2,$3)',[i+1,categories[i],'kirana-'+categories[i].toLowerCase().replace(/[^a-z0-9]+/g,'-')]);
  let variant=0;
  for(let i=0;i<catalog.products.length;i++){
   const p=catalog.products[i],id=10001+i,sku='DEMO-GROCERY-'+id;
   await db.query(`INSERT INTO products(product_id,supplier_id,category_id,product_name,product_name_mr,description,short_description,sku,cost_price,selling_price,size_or_quantity,product_status,slug,pack_size,pack_unit) VALUES($1,1,$2,$3,$4,$5,$5,$6,0,$7,$8,'active',$9,$10,$11)`,[id,categories.indexOf(p.category)+1,p.name,p.name_mr,catalog.notice,sku,p.demo_prices[0],p.packs[0],p.name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),p.packs[0].split(' ')[0],p.packs[0].split(' ').slice(1).join(' ')]);
   for(let j=0;j<p.packs.length;j++){
    const vid=20001+variant++;
    await db.query('INSERT INTO product_variants(variant_id,product_id,sku,size,price_override,is_default) VALUES($1,$2,$3,$4,$5,$6)',[vid,id,sku+'-'+j,p.packs[j],p.demo_prices[j],j===0?1:0]);
    await db.query('INSERT INTO inventory(inventory_id,variant_id,supplier_id,available_stock,purchase_price) VALUES($1,$2,1,$3,0)',[vid,vid,p.demo_stock[j]]);
   }
  }
  // Enforce the demo boundary even for old clients or direct API calls.
  await db.query(`CREATE OR REPLACE FUNCTION block_demo_grocery_ordering() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM product_variants v JOIN products p ON p.product_id=v.product_id WHERE v.variant_id=NEW.variant_id AND p.sku LIKE 'DEMO-GROCERY-%') THEN RAISE EXCEPTION 'Demo catalog: ordering is disabled'; END IF; RETURN NEW; END $$`);
  for(const table of ['cart_items','order_items']){
   await db.query(`DROP TRIGGER IF EXISTS block_demo_grocery_ordering ON ${table}`);
   await db.query(`CREATE TRIGGER block_demo_grocery_ordering BEFORE INSERT OR UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION block_demo_grocery_ordering()`);
  }
  await db.query('COMMIT');
  console.log('Completed: admins preserved, 15 demo products, '+variant+' variants; database blocks demo ordering.');
 }catch(e){await db.query('ROLLBACK');throw e}finally{db.release()}
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>pool.end());
