const hindi = require('../services/hindiProducts.json');
function check(valid,status=400){
  if(!valid) throw Object.assign(new Error('Invalid shopping request'),{status});
}
async function catalog(db,user){
  const cart=await db.get("SELECT cart_id FROM cart WHERE user_id=? AND status='active' ORDER BY created_at DESC LIMIT 1",[user]);
  const rows=await db.all(`SELECT v.variant_id AS id,p.product_name AS name,p.product_name_mr AS mr,
    coalesce(v.size,'') AS size,coalesce(v.price_override,p.selling_price) AS price,
    coalesce(i.available_stock,0) AS stock,coalesce(ci.quantity,0) AS cart
    FROM product_variants v JOIN products p USING(product_id)
    JOIN categories c ON c.category_id=p.category_id
    LEFT JOIN ${require('../services/saleableInventory')(db)} i ON i.variant_id=v.variant_id
    LEFT JOIN cart_items ci ON ci.variant_id=v.variant_id AND ci.cart_id=?
    WHERE c.category_slug LIKE 'kirana-%' AND p.product_status='active' AND v.status='active'
    ORDER BY p.product_name,v.variant_id`,[cart?.cart_id??null]);
  return {cart,packs:rows.map(p=>({...p,price:Number(p.price),stock:Number(p.stock),cart:Number(p.cart),hi:hindi[p.name]}))};
}
async function history(db,user){
  const rows=await db.all(`SELECT o.order_id,o.order_number,oi.variant_id,oi.unit_price,oi.quantity,
    coalesce(oi.product_snapshot->>'size',v.size,'') AS size,
    coalesce(oi.product_snapshot->>'product_name',p.product_name) AS name
    FROM orders o JOIN order_items oi USING(order_id)
    JOIN product_variants v ON v.variant_id=oi.variant_id JOIN products p ON p.product_id=v.product_id
    WHERE o.user_id=? AND o.status='completed' ORDER BY o.placed_at DESC,o.order_id DESC,oi.order_item_id`,[user]);
  const orders=new Map(), counts=new Map();
  for(const r of rows){
    const id=r.order_id;
    if(!orders.has(id))orders.set(id,{id,number:r.order_number||id,items:[]});
    const items=orders.get(id).items;
    const item={id:r.variant_id,name:r.name,size:r.size,price:Number(r.unit_price),qty:Number(r.quantity)};
    const previous=items.find(x=>x.id===item.id);
    if(previous){previous.qty+=item.qty;continue;}
    items.push(item);
    if(!counts.has(item.id))counts.set(item.id,{...item,qty:1,count:0});
    counts.get(item.id).count++;
  }
  return {orders:[...orders.values()],frequent:[...counts.values()].sort((a,b)=>b.count-a.count).slice(0,12)};
}
function validate(items){
  check(Array.isArray(items)&&items.length<=100);
  const seen=new Set();
  for(const x of items){
    check(Number.isSafeInteger(x?.id)&&x.id>0&&!seen.has(x.id)&&Number.isInteger(x.qty)&&x.qty>0&&x.qty<=99);
    seen.add(x.id);
  }
}
async function save(db,user,body,state,packs){
  check(body.revision===state.revision,409);
  check(Array.isArray(body.lists)&&body.lists.length<=20);
  function clean(items,old=[]){
    validate(items);
    return items.map(({id,qty})=>{
      const p=old.find(x=>x.id===id)||packs.find(x=>x.id===id);
      check(p,409);
      return {id,qty,price:p.price,size:p.size,name:p.name};
    });
  }
  const names=new Set();
  const lists=body.lists.map(l=>{
    check(typeof l?.name==='string'&&l.name.trim()&&l.name.length<=40);
    const name=l.name.trim();
    check(!names.has(name.toLowerCase()));names.add(name.toLowerCase());
    return {name,items:clean(l.items,state.lists.find(x=>x.name===name)?.items)};
  });
  const favorites=clean(body.favorites,state.favorites);
  const result=await db.get(`INSERT INTO customer_shopping(user_id,favorites,lists) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET favorites=excluded.favorites, lists=excluded.lists,
    revision=customer_shopping.revision+1,updated_at=now() WHERE customer_shopping.revision=?
    RETURNING revision,lists,favorites`,[user,JSON.stringify(favorites),JSON.stringify(lists),state.revision]);
  check(result,409);
  return result;
}
async function add(db,user,items,cart,packs){
  validate(items);check(items.length);
  for(const x of items){
    const p=packs.find(p=>p.id===x.id);
    check(p&&p.price===x.price&&p.size===x.size&&p.cart===x.cart&&p.cart+x.qty<=Math.min(99,p.stock),409);
  }
  const id=cart?.cart_id??(await db.get("INSERT INTO cart(user_id,status) VALUES(?,'active') RETURNING cart_id",[user])).cart_id;
  for(const x of items){
    const p=packs.find(p=>p.id===x.id);
    if(p.cart)await db.run('UPDATE cart_items SET quantity=?,unit_price=?,updated_at=now() WHERE cart_id=? AND variant_id=?',[p.cart+x.qty,p.price,id,p.id]);
    else await db.run('INSERT INTO cart_items(cart_id,variant_id,quantity,unit_price) VALUES(?,?,?,?)',[id,p.id,x.qty,p.price]);
    p.cart+=x.qty;
  }
}
module.exports=db=>async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{
    const user=req.userId;
    const result=await db.withContext(async()=>{
      await db.exec('BEGIN');
      try{
        const {cart,packs}=await catalog(db,user);
        let state=await db.get('SELECT favorites,lists,revision FROM customer_shopping WHERE user_id=?',[user])||{favorites:[],lists:[],revision:0};
        if(req.method==='PUT')state=await save(db,user,req.body||{},state,packs);
        if(req.method==='POST')await add(db,user,req.body?.items,cart,packs);
        const data={...state,packs,...await history(db,user)};
        await db.exec('COMMIT');
        return data;
      }catch(err){await db.exec('ROLLBACK').catch(()=>{});throw err;}
    });
    res.json(result);
  }catch(e){
    const status=['40001','23505','40P01'].includes(e.code)?409:[400,409].includes(e.status)?e.status:500;
    if(status===500)console.error('Shopping failed',e.code);
    res.status(status).json({message:'Could not complete shopping request.'});
  }
};
