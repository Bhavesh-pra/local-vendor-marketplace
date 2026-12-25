const {indiaDateOffset}=require('./indiaDate');
const {createHash}=require('node:crypto');
const round=x=>Math.round(x*100)/100;
function check(ok,message='Check the information and retry.'){
 if(!ok)throw Object.assign(new Error(message),{shop:true})
}
function num(x,min=0,max=10000000,integer=false){
 check(['string','number'].includes(typeof x)&&/^\d+(\.\d{1,2})?$/.test(String(x))&&+x>=min&&+x<=max&&(!integer||Number.isSafeInteger(+x)),'Check the quantity or amount.');
 return +x
}
function str(x,max=100,optional=false){
 check(typeof x==='string'&&(optional||x.trim())&&x.trim().length<=max&&!/[\x00-\x1f]/.test(x),'Check the required text fields.');
 return x.trim()
}
function date(x){
 check(typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x,'Use a valid YYYY-MM-DD date.');
 return x
}
async function packs(db){
 const rows=await db.all(`SELECT v.variant_id id,p.product_id product,p.product_name AS name,coalesce(v.size,'') AS size,
 coalesce(v.barcode,'') barcode,coalesce(v.price_override,p.selling_price) price,
 coalesce(nullif(v.cost_override,0),nullif(i.purchase_price,0),p.cost_price,0) cost,
 i.available_stock stock,coalesce(i.reorder_level,0) AS level,concat_ws('-',extract(epoch from p.updated_at),extract(epoch from v.updated_at),i.reorder_level) AS version,
 coalesce((SELECT sum(quantity) FROM shop_lots l WHERE l.variant_id=v.variant_id AND l.expiry<(now() AT TIME ZONE 'Asia/Kolkata')::date),0) expired
 FROM product_variants v JOIN products p USING(product_id) JOIN categories c USING(category_id)
 JOIN inventory i ON v.variant_id=i.variant_id
 WHERE c.category_slug LIKE 'kirana-%' AND p.product_status='active' AND v.status='active'
 ORDER BY p.product_name,v.variant_id`);
 return rows.map(p=>({...p,price:+p.price,cost:+p.cost,available:+p.stock-Number(p.expired)}))
}
const suppliers=db=>db.all(`SELECT s.supplier_id id,s.supplier_name AS name,coalesce(s.contact_phone,'') phone,
 coalesce(s.address_line_1,'') address,coalesce(sum(CASE WHEN r.kind='purchase' THEN r.amount-(r.payload->>'paid')::numeric WHEN r.kind='payment' THEN -r.amount ELSE 0 END),0) AS due
 FROM suppliers s LEFT JOIN shop_records r ON s.supplier_id=r.supplier WHERE s.supplier_status='active' GROUP BY s.supplier_id ORDER BY s.supplier_name`);
const customers=db=>db.all(`SELECT c.store_customer_id id,c.customer_name AS name,c.phone,c.udhari_enabled=1 enabled,
 coalesce(sum(CASE WHEN e.entry_type IN ('debit','adjustment_debit') THEN e.amount ELSE -e.amount END),0) balance
 FROM store_customers c LEFT JOIN udhari_entries e USING(store_customer_id) GROUP BY c.store_customer_id ORDER BY c.customer_name`);
function validateEdits(list,all){
 check(Array.isArray(list)&&list.length>0&&list.length<=500);
 const seen=new Set(),names=new Map();
 return list.map(x=>{
 const p=all.find(p=>p.id===x?.id);
 check(p&&p.version===x.version&&!seen.has(p.id),'Refresh pack data and check for duplicates.');seen.add(p.id);
 const name=str(x.name,120),barcode=str(x.barcode||'',60,true),price=num(x.price,.01),cost=num(x.cost),level=num(x.level,0,100000,true);
 check(!barcode||/^[A-Za-z0-9._-]+$/.test(barcode),'Use a plain barcode.');
 check(cost<=price,'Selling price is below cost.');
 check(!names.has(p.product)||names.get(p.product)===name,'Use the same name for every size.');names.set(p.product,name);
 return {id:p.id,product:p.product,size:p.size,version:p.version,name,price,cost,level,barcode};
 })
}
async function move(db,actor,p,delta,kind,note){
 const updated=await db.get('UPDATE inventory SET available_stock=available_stock+?,updated_at=now() WHERE variant_id=? AND available_stock+?>=0 RETURNING available_stock',[delta,p.id,delta]);
 check(updated,'Not enough stock.');
 await db.run('INSERT INTO inventory_movements(variant_id,actor_user_id,movement_type,quantity_change,previous_quantity,new_quantity,notes) VALUES(?,?,?,?,?,?,?)',[p.id,actor,kind,delta,p.stock,updated.available_stock,note]);
}
async function record(db,actor,a){
 check(String(actor)===String(a.owner)&&typeof a.key==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(a.key),'Invalid bill identity.');
 const hash=createHash('sha256').update(JSON.stringify(a)).digest('hex');
 const old=await db.get('SELECT * FROM shop_records WHERE token=?',[a.key]);
 if(old){check(old.actor===actor&&old.fingerprint===hash,'Reference already used.');return old.kind==='sale'?{bill:{...old.payload,number:old.id}}:{ok:true}}
 const now=indiaDateOffset(),kind=a.kind,day=date(a.date??now);
 check(day<=now,'Date cannot be in the future.');
 const save=async(payload,amount=0,supplier=null,ref=null)=>{
  check(Number.isFinite(amount)&&amount>=0&&amount<=100000000,'Amount out of range.');
  const row=await db.get('INSERT INTO shop_records(token,actor,kind,business_day,amount,supplier,ref,payload,fingerprint) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id',[a.key,actor,kind,day,amount,supplier,ref,JSON.stringify(payload),hash]);
  return row.id;
 };
 if(kind==='supplier'||kind==='customer'){
   const name=str(a.name),phone=str(a.phone,16);
   check(/^\+?\d{10,15}$/.test(phone),'Enter a valid phone number.');
   if(kind==='supplier'){
    const address=str(a.address||'',200,true);
    if(a.id)check((await db.run('UPDATE suppliers SET supplier_name=?,contact_phone=?,address_line_1=?,updated_at=now() WHERE supplier_id=?',[name,phone,address,a.id])).changes);
    else await db.run("INSERT INTO suppliers(supplier_name,contact_phone,address_line_1,supplier_status) VALUES(?,?,?,'active')",[name,phone,address]);
   }else{
    check(!await db.get('SELECT 1 FROM store_customers WHERE phone=?',[phone]),'Customer already exists.');
    await db.run("INSERT INTO store_customers(customer_name,phone,village,due_cycle,created_by,udhari_enabled) VALUES(?,?,'Kashele','month_end',?,1)",[name,phone,actor]);
   }
   await save({name});return {ok:true}
 }
 if(['expense','payment','credit'].includes(kind)){
   const amount=num(a.amount,.01),note=str(a.note,200);
   if(kind==='payment'){
     const s=(await suppliers(db)).find(x=>x.id===a.supplier);
     check(s&&amount<=Number(s.due),'Check outstanding supplier dues.');
     await save({note,name:s.name},amount,s.id);
   }else if(kind==='credit'){
     const c=(await customers(db)).find(x=>x.id===a.customer);
     check(c&&amount<=Number(c.balance),'Payment exceeds balance.');
     const n=await save({customer:c.id,note},amount);
     await db.run("INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,note,reference,created_by) VALUES(?,'credit',?,?,?,?,?)",[c.id,amount,now,note,'POS-C-'+n,actor]);
   }else await save({note},amount);
   return {ok:true}
 }
 const all=await packs(db);
 if(kind==='edit'){
   const items=validateEdits(a.items,all);
   for(const x of items){
    const p=all.find(p=>p.id===x.id);
    if(x.name!==p.name)await db.run('UPDATE products SET product_name=?,updated_at=now() WHERE product_id=?',[x.name,x.product]);
    await db.run('UPDATE product_variants SET barcode=?,price_override=?,cost_override=?,updated_at=now() WHERE variant_id=?',[x.barcode||null,x.price,x.cost||null,x.id]);
    await db.run('UPDATE inventory SET reorder_level=?,updated_at=now() WHERE variant_id=?',[x.level,x.id]);
    if(x.price!==p.price||x.cost!==p.cost)await move(db,actor,p,0,'price','Price '+p.price+' → '+x.price+' | Cost '+p.cost+' → '+x.cost);
   }
   await save({items});return {ok:true}
 }
 if(kind==='adjust'){
   const p=all.find(x=>x.id===a.id),qty=num(a.qty,1,100000,true),note=str(a.note,180);
   check(p&&['found','damaged','expired','missing'].includes(a.reason));
   const delta=a.reason==='found'?qty:-qty;
   if(delta<0){
    const lot=num(a.lot,0,2147483647,true);
    await db.get("SELECT set_config('hariom.loss_lot',?,true)",[String(lot)]);
   }
   await move(db,actor,p,delta,a.reason,note);
   await save({id:p.id,delta,note,reason:a.reason,cost:p.cost},round(-delta*p.cost)>0?round(-delta*p.cost):0);
   return {ok:true}
 }
 check(['purchase','sale'].includes(kind)&&Array.isArray(a.lines)&&a.lines.length>0&&a.lines.length<=200);
 const seen=new Set(),buy=kind==='purchase';
 const lines=a.lines.map(x=>{
    const p=all.find(p=>p.id===x.id),qty=num(x.qty,1,9999,true);
    check(p&&!seen.has(x.id),'Missing or duplicate product.');seen.add(x.id);
    const line={id:p.id,name:p.name,size:p.size,price:p.price,qty,cost:p.cost};
    if(buy){
      line.cost=num(x.cost,.01);line.batch=str(x.batch,64);line.expiry=date(x.expiry);
      check(line.expiry>=now,'Reject expired deliveries.');
    }else{
      check(qty<=p.available,'Insufficient saleable stock for '+p.name);
      check(p.price>0&&x.price===p.price&&x.size===p.size&&x.name===p.name,'Pack or price changed. Reconcile this bill.');
    }
    return line;
 });
 const amount=round(lines.reduce((n,x)=>n+x.qty*(buy?x.cost:x.price),0));
 if(buy){
    const s=(await suppliers(db)).find(x=>x.id===a.supplier);
    check(s,'Select supplier.');const invoice=str(a.invoice,64),paid=num(a.paid,0,amount);
    const n=await save({invoice,paid,lines,name:s.name},amount,s.id,invoice);
    for(const x of lines){
      await move(db,actor,all.find(p=>p.id===x.id),x.qty,'purchase',invoice);
      await db.run('INSERT INTO shop_lots(receipt,variant_id,batch,quantity,expiry,cost) VALUES(?,?,?,?,?,?)',[n,x.id,x.batch,x.qty,x.expiry,x.cost]);
      await db.run('UPDATE inventory SET purchase_price=?,last_restock_date=now() WHERE variant_id=?',[x.cost,x.id]);
      await db.run('UPDATE product_variants SET cost_override=?,updated_at=now() WHERE variant_id=?',[x.cost,x.id]);
    }
    return {ok:true}
 }
 check(['cash','upi','udhari'].includes(a.method));
 const bill={key:a.key,date:day,method:a.method,lines};
 if(a.member){
   const m=await db.get('SELECT user_id FROM club_members WHERE member=?',[str(a.member,20).toUpperCase()]);
   check(m,'Check the private member code.');bill.memberId=m.user_id;
 }
 if(a.method==='upi')bill.ref=str(a.ref,60);
 if(a.method==='udhari'){
    const c=(await customers(db)).find(x=>x.id===a.customer);
    check(c?.enabled&&date(a.due)>=day,'Check approved customer and due date.');
    const linked=await db.get("SELECT user_id FROM store_customers WHERE store_customer_id=?",[c.id]);
    if(linked?.user_id){
      check(!bill.memberId||bill.memberId===linked.user_id,'Member and Udhari account do not match.');
      bill.memberId=linked.user_id;
    }
    bill.customer=c.id;bill.due=a.due;
 }
 const n=await save(bill,amount,null,bill.ref||null);
 if(bill.customer)await db.run("INSERT INTO udhari_entries(store_customer_id,entry_type,amount,entry_date,due_date,note,reference,created_by) VALUES(?,'debit',?,?,?,?,?,?)",[bill.customer,amount,day,bill.due,'Counter sale #'+n,'POS-'+n,actor]);
 for(const x of lines)await move(db,actor,all.find(p=>p.id===x.id),-x.qty,'pos','POS-'+n);
 return {bill:{...bill,number:n}};
}

async function dashboard(db,period){
 const days=Number(period||1);check([1,7,30].includes(days));
 const date=indiaDateOffset(),start=indiaDateOffset(1-days);
 const all=await packs(db),vendors=await suppliers(db),accounts=await customers(db);
 const lots=await db.all(`SELECT l.id,l.batch,l.expiry::text expiry,l.variant_id pack,
  p.product_name||' '||coalesce(v.size,'') AS name,l.quantity qty,l.expiry-?::date AS days FROM shop_lots l
  JOIN product_variants v USING(variant_id) JOIN products p USING(product_id)
  WHERE l.quantity>0 ORDER BY l.expiry`,[date]);
 const moves=await db.all(`SELECT movement_id id,variant_id pack,movement_type kind,quantity_change qty,notes note,
 (created_at AT TIME ZONE 'Asia/Kolkata')::date::text AS date FROM inventory_movements ORDER BY movement_id DESC LIMIT 300`);
 const orders=await db.all(`SELECT o.order_id id,o.order_number AS number,o.status,o.total_amount total,o.customer_name AS name,o.customer_phone phone,
 o.fulfillment_method AS method,concat_ws(' ',o.payment_method,o.payment_status,o.payment_mode) payment,concat_ws(' ',o.address_line_1,o.delivery_landmark,o.delivery_village,o.pickup_date,o.pickup_time) address,
 string_agg(concat(p.product_name,' ',v.size,' × ',oi.quantity),', ') items
 FROM orders o JOIN order_items oi USING(order_id) JOIN product_variants v USING(variant_id) JOIN products p ON p.product_id=v.product_id
 WHERE o.status IN ('pending','placed','confirmed','packed','out_for_delivery','ready_for_pickup') GROUP BY o.order_id ORDER BY o.placed_at`);
 const records=await db.all(`SELECT id AS number,token AS key,payload,kind,amount,business_day::text AS date FROM shop_records
 WHERE kind IN ('purchase','payment','expense','adjust','sale') ORDER BY id DESC`);
 const list=kind=>records.filter(r=>r.kind===kind).map(({payload,...r})=>({...r,...payload}));
 const bills=list('sale'),expenses=list('expense'),losses=list('adjust').filter(x=>x.delta<0&&x.date>=start);
 const online=await db.all(`SELECT oi.variant_id id,oi.quantity qty,coalesce(c.cost,0) cost,
 (o.placed_at AT TIME ZONE 'Asia/Kolkata')::date::text AS date,
 oi.line_total*(1-least(1,greatest(0,coalesce(o.discount_amount,0)-CASE WHEN cp.coupon_type='free_shipping' THEN coalesce(o.discount_amount,0) ELSE 0 END)/nullif(o.subtotal_amount,0))) revenue
 FROM order_items oi JOIN orders o USING(order_id) LEFT JOIN shop_order_cost c ON c.item=oi.order_item_id
 LEFT JOIN coupons cp ON cp.coupon_id=o.coupon_id WHERE o.status='completed' AND (o.placed_at AT TIME ZONE 'Asia/Kolkata')::date>=?::date`,[indiaDateOffset(-29)]);
 const sold=[...online,...bills.filter(b=>b.date>=indiaDateOffset(-29)).flatMap(b=>b.lines.map(x=>({...x,revenue:x.qty*x.price,date:b.date})))];
 const sum=(a,fn)=>round(a.reduce((n,x)=>n+Number(fn(x)),0));
 function totals(rows){
   const sales=sum(rows,x=>x.revenue),profit=rows.some(x=>!(x.cost>0))?null:round(sales-sum(rows,x=>x.qty*x.cost));
   return {sales,profit,sold:sum(rows,x=>x.qty),margin:sales&&profit!=null?round(100*profit/sales):null}
 }
 for(const p of all){
   const rows=sold.filter(x=>x.id===p.id);
   const rate=sum(rows,x=>x.qty)/30;
   Object.assign(p,totals(rows.filter(x=>x.date>=start)),{days:rate?Math.floor(p.available/rate):null,
    restock:Math.max(0,Math.max(p.level*2,p.level+1,Math.ceil(14*rate))-p.available)});
 }
 const {sales,profit}=totals(sold.filter(x=>x.date>=start));
 const spend=sum(expenses.filter(x=>x.date>=start),x=>x.amount),loss=losses.some(x=>!x.cost)?null:sum(losses,x=>x.amount);
 const stats={'Merchandise sales':sales,'Gross profit':profit,'Expenses':spend,'Stock loss':loss,
 'Net after recorded costs':profit==null||loss==null?null:round(profit-spend-loss),
 'Inventory at cost':all.some(x=>x.stock>0&&!x.cost)?null:sum(all,x=>x.cost*x.stock),
 'Customer dues':sum(accounts,x=>Math.max(0,x.balance)),'Supplier dues':sum(vendors,x=>x.due)};
 return {date,stats,packs:all.sort((a,b)=>b.sold-a.sold),customers:accounts,suppliers:vendors,orders,lots,moves,
 expenses,bills,purchases:list('purchase'),payments:list('payment')};
}
module.exports={packs,validateEdits,dashboard,record,check};

