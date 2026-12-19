const { createHash } = require('node:crypto');

const guestTransaction = Symbol('guestTransaction');

function validatePickup(input) {
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 80 ||
      typeof input.phone !== 'string' || !/^[6-9]\d{9}$/.test(input.phone) ||
      typeof input.key !== 'string' || !/^[\w-]{16,80}$/.test(input.key) ||
      input.paymentMethod !== 'COD' || !['pickup','delivery'].includes(input.fulfillment_method) ||
      (input.fulfillment_method === 'delivery' && (!Number.isSafeInteger(Number(input.delivery_area_id)) || !/^\d{6}$/.test(String(input.delivery_pincode || '')))) ||
      !Array.isArray(input.items) || !input.items.length || input.items.length > 50) return false;
  const seen = new Set();
  for (const row of input.items) {
    if (!row || !Number.isSafeInteger(row.variant_id) || row.variant_id < 1 || seen.has(row.variant_id) ||
        !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 99 ||
        !Number.isFinite(row.price) || row.price <= 0) return false;
    seen.add(row.variant_id);
  }
  return true;
}

function guestPickup(database, placeOrder) {
  return async (req, res) => {
    if (!validatePickup(req.body)) return res.status(400).json({message:'Check your name, mobile number and basket.'});
    const { name, phone, key, items } = req.body;
    const hash = createHash('sha256').update(key).digest('hex');
    const email = 'guest-' + hash + '@example.invalid';
    try {
      const result = await database.withContext(async () => {
        await database.run('BEGIN');
        const prior = await database.get(`SELECT o.order_number, o.customer_phone FROM users u
          JOIN orders o USING(user_id) WHERE u.email=? AND u.status='inactive' AND u.password_hash='!'`, [email]);
        if (prior) {
          await database.run('ROLLBACK');
          return prior.customer_phone === phone ? {code:200, body:{order_number:prior.order_number}} :
            {code:409, body:{message:'This checkout was already submitted.'}};
        }

        // An inactive owner satisfies existing foreign keys. Never issue a session for this row.
        const {lastID:userId} = await database.run(
          "INSERT INTO users(username,email,password_hash,status) VALUES (?,?,'!','inactive')",
          ['guest-' + hash.slice(0,20),email]);
        const {lastID:cart_id} = await database.run("INSERT INTO cart(user_id,status) VALUES (?,'active')",[userId]);
        const inserted = await database.run(`
          INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price)
          SELECT ?,v.variant_id,x.quantity,COALESCE(v.price_override,p.selling_price)
          FROM jsonb_to_recordset(?::jsonb) AS x(variant_id integer,quantity integer,price numeric)
          JOIN product_variants v ON v.variant_id=x.variant_id
          JOIN products p ON p.product_id=v.product_id
          JOIN inventory i ON i.variant_id=v.variant_id
          WHERE v.status='active' AND p.product_status='active' AND p.sku NOT LIKE 'DEMO-GROCERY-%'
            AND i.available_stock>=x.quantity AND COALESCE(v.price_override,p.selling_price)=x.price
        `,[cart_id,JSON.stringify(items)]);
        if (inserted.changes !== items.length) {
          await database.run('ROLLBACK');
          return {code:409,body:{message:'Price or availability changed. Review the basket.'}};
        }
        const reply = {status(code){this.code=code;return this;},json(body){this.body=body;}};
        await placeOrder({userId,[guestTransaction]:true,body:{
          cart_id,name:name.trim(),phone,fulfillment_method:req.body.fulfillment_method,paymentMethod:'COD',
          delivery_area_id:req.body.delivery_area_id,delivery_pincode:req.body.delivery_pincode,
          delivery_landmark:req.body.delivery_landmark,delivery_run_id:req.body.delivery_run_id,
          delivery_run_date:req.body.delivery_run_date,pickup_time:req.body.pickup_time,pickup_date:req.body.pickup_date,
        }},reply);
        if (reply.code !== 201 || !reply.body?.order_number) {
          await database.run('ROLLBACK');
          return {code:reply.code || 500,body:reply.body || {message:'Checkout failed.'}};
        }
        await database.run('COMMIT');
        return {code:201,body:{order_number:reply.body.order_number}};
      });
      return res.status(result.code).json(result.body);
    } catch {
      return res.status(503).json({message:'Checkout unavailable. Retry the same request.'});
    }
  };
}
function guestQuote(database) {
  return async (req,res) => {
    const {items,fulfillment_method,delivery_area_id,delivery_pincode,delivery_run_id,delivery_run_date} = req.body || {};
    if (!Array.isArray(items) || !items.length || items.length > 50 ||
        items.some(x=>!Number.isSafeInteger(x.variant_id)||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>99||!Number.isFinite(x.price)) ||
        new Set(items.map(x=>x.variant_id)).size !== items.length ||
        !['pickup','delivery'].includes(fulfillment_method)) return res.status(400).json({message:'Check your basket.'});
    try {
      const rows=await database.all(`SELECT v.variant_id,COALESCE(v.price_override,p.selling_price) AS price,i.available_stock
        FROM product_variants v JOIN products p USING(product_id) JOIN inventory i USING(variant_id)
        WHERE v.variant_id=ANY(?) AND v.status='active' AND p.product_status='active' AND p.sku NOT LIKE 'DEMO-GROCERY-%'`,
        [items.map(x=>x.variant_id)]);
      const byId=new Map(rows.map(row=>[row.variant_id,row]));
      let subtotal=0;
      for(const item of items){
        const row=byId.get(item.variant_id);
        if(!row||Number(row.price)!==item.price||Number(row.available_stock)<item.quantity)
          return res.status(409).json({message:'Price or availability changed. Review the basket.'});
        subtotal+=Number(row.price)*item.quantity;
      }
      const delivery=await require('./deliveryService').calculateDeliveryCharge(database,{
        fulfillment_method,delivery_area_id,pincode:delivery_pincode,
        delivery_run:{delivery_run_id,date:delivery_run_date},subtotal,
      });
      return res.json({subtotal,shipping_fee:delivery.shipping_fee,total:subtotal+delivery.shipping_fee,
        fulfillment_method,delivery_run_date:delivery.delivery_run_date,delivery_run_time:delivery.delivery_run_time});
    }catch(error){
      if (['NO_DELIVERY_RUN','INVALID_DELIVERY_AREA','INVALID_DELIVERY_PINCODE','DELIVERY_NOT_CONFIGURED'].includes(error.code))
        return res.status(409).json({message:error.message});
      return res.status(503).json({message:'Could not calculate checkout total.'});
    }
  };
}
module.exports = {guestTransaction, guestPickup, guestQuote, validatePickup};
