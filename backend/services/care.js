const {randomInt,createHmac}=require('node:crypto');
const {indiaDateOffset:today}=require('./indiaDate');
const {getDeliveryRunOptions,getRules,calculateDeliveryCharge}=require('./deliveryService');
const {createNotification}=require('./notificationService');
const {allowedStatuses}=require('./orderLifecycle');
const {adjustInventory}=require('./inventoryService');
const {catalog,quote}=require('./deals');
const hindi=require('./hindiProducts.json');
const error='Check details and refresh|माहिती तपासून पुन्हा पहा|जानकारी जाँचकर फिर देखें';
function check(v,msg=error){if(!v)throw Object.assign(new Error(msg),{care:true})}
const text=(v,max=180)=>{check(typeof v==='string'&&v.trim()&&v.length<=max&&!/[\u0000-\u001f]/.test(v));return v.trim()};
const num=(v,max=1000000,int=false)=>{check(['string','number'].includes(typeof v)&&/^\d+(\.\d{1,2})?$/.test(String(v))&&+v<=max&&(!int||Number.isInteger(+v)));return +v};
const round=v=>Math.round(v*100)/100;
const validDay=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const time=()=>new Date(Date.now()+19800000).toISOString().slice(0,16).replace('T',' ');
const pendingCash=o=>o.payment_method==='COD'&&o.payment_mode!=='udhari'&&['pending','failed'].includes(o.payment_status);
const version=o=>[o.rev||0,o.status,o.payment_status,Number(o.total_amount),o.stamp].join('/');
const orderSQL=`SELECT o.*,extract(epoch from o.updated_at)::text stamp,t.driver,t.version rev,t.checked,t.proposal,t.failed,t.upi,t.feedback,
 u.username partner,u.phone contact FROM orders o LEFT JOIN care_tasks t ON t.order_id=o.order_id LEFT JOIN users u ON u.user_id=t.driver`;
const itemsSQL=`SELECT i.order_id,i.order_item_id id,i.variant_id variant,i.quantity qty,i.unit_price price,i.line_total total,
 coalesce(i.product_snapshot->>'product_name',p.product_name) AS name,p.product_name_mr mr,coalesce(v.size,'') AS size,
 v.barcode,p.product_id product,r.review_id review,r.owner_reply reply FROM order_items i JOIN product_variants v USING(variant_id)
 JOIN products p ON p.product_id=v.product_id LEFT JOIN reviews r ON r.order_item_id=i.order_item_id`;
const getLines=(db,id)=>db.all(itemsSQL+' WHERE i.order_id=? ORDER BY i.order_item_id',[id]);
const stamp="(created_at AT TIME ZONE 'Asia/Kolkata')";
async function closing(db,day){
 check(validDay(day)&&day<=today());
 const events=await db.all(`SELECT kind,order_id,detail FROM care_actions WHERE ${stamp}::date=?::date`,[day]);
 const rows=await db.all(`SELECT t.driver AS id,u.username AS name,o.order_number AS number,t.collected,t.channel,s.note,s.received
 FROM care_tasks t JOIN orders o USING(order_id) JOIN users u ON u.user_id=t.driver LEFT JOIN care_settlements s ON s.driver=t.driver AND s.day=t.settled_day
 WHERE t.settled_day=?::date ORDER BY t.driver,o.order_id`,[day]);
 const map=new Map();
 for(const x of rows){
  const m=map.get(x.id)||{id:x.id,name:x.name,cash:0,upi:0,received:Number(x.received||0),note:x.note||'',orders:[]};
  if(['cash','upi'].includes(x.channel))m[x.channel]=round(m[x.channel]+Number(x.collected));
  m.orders.push(x.number);map.set(x.id,m)
 }
 const settlements=[...map.values()].map(x=>({...x,orders:x.orders.join(', ')}));
 const count=k=>new Set(events.filter(x=>x.kind===k).map(x=>x.order_id)).size;
 const sum=(list,fn)=>round(list.reduce((n,x)=>n+Number(fn(x)||0),0));
 const collected=sum(settlements,x=>x.cash),upi=sum(settlements,x=>x.upi);
 const outstanding=await db.get(`SELECT coalesce(sum(o.total_amount),0) AS amount FROM orders o WHERE o.status='out_for_delivery' AND o.payment_method='COD' AND o.payment_mode<>'udhari' AND o.payment_status IN ('pending','failed')
 AND EXISTS(SELECT 1 FROM care_actions a WHERE a.order_id=o.order_id AND a.kind='collect' AND (a.created_at AT TIME ZONE 'Asia/Kolkata')::date=?::date)`,[day]);
 const due=+outstanding.amount;
 const cost=await db.get("SELECT coalesce(sum(amount),0) total FROM shop_records WHERE kind='expense' AND business_day=?::date AND payload->>'source'='delivery'",[day]);
 return {day,settlements,summary:{sent:count('collect'),completed:count('deliver'),failed:count('fail'),rescheduled:count('reschedule'),expected:round(collected+upi+due),collected,upi,due,expenses:+cost.total,difference:round(collected-sum(settlements,x=>x.received))}}
}
async function snapshot(db,u,admin,day){
 const driver=!!await db.get('SELECT 1 FROM care_partners WHERE user_id=? AND enabled',[u]);
 const own=await db.all(orderSQL+(admin?'':' WHERE o.user_id=?'+(driver?' OR t.driver=?':''))+' ORDER BY o.order_id DESC',admin?[]:driver?[u,u]:[u]);
 const ids=own.map(x=>x.order_id);
 const lines=ids.length?await db.all(itemsSQL+' WHERE i.order_id=ANY(?::int[]) ORDER BY i.order_item_id',[ids]):[];
 const events=ids.length?await db.all(`SELECT order_id,kind,detail,to_char(${stamp},'YYYY-MM-DD HH24:MI') AS at FROM care_actions WHERE order_id=ANY(?::int[]) ORDER BY id`,[ids]):[];
 const tickets=ids.length?await db.all('SELECT id,order_id,issue,state,log FROM care_tickets WHERE order_id=ANY(?::int[]) ORDER BY id DESC',[ids]):[];
 const data={admin,driver,orders:[],jobs:[],runs:await getDeliveryRunOptions(db)};
 for(const o of own){
  const id=o.order_id,mine=o.user_id===u,open=['packed','out_for_delivery'].includes(o.status);
  const items=lines.filter(i=>i.order_id===id).map(i=>({...i,hi:hindi[i.name],barcode:admin?i.barcode:undefined}));
  const base={id,mine,number:o.order_number,version:version(o),date:new Date(o.placed_at).toISOString().slice(0,10),status:o.status,mode:o.fulfillment_method,
   slot:[o.delivery_run_date||o.pickup_date,o.delivery_run_time||o.pickup_time].filter(Boolean).join(' '),
   total:+o.total_amount,discount:+o.discount_amount,shipping:+o.shipping_amount,payment:(o.payment_mode==='udhari'?'Udhari':o.payment_method)+' · '+o.payment_status,
   cash:pendingCash(o),failed:!!o.failed,checked:o.checked||[],items};
  const contact={customer:o.customer_name,phone:o.customer_phone,address:[o.address_line_1,o.address_line_2,o.delivery_landmark,o.delivery_village,o.delivery_pincode].filter(Boolean).join(', ')};
  if(driver&&o.driver===u)data.jobs.push({...base,...(open?contact:{}),upi:open&&o.upi&&pendingCash(o)?o.upi:null,items:open?items.map(({name,mr,hi,size,qty,total,id})=>({name,mr,hi,size,qty,total,id})):[],checked:[],tickets:[]});
  if(!mine&&!admin)continue;
  const timeline=events.filter(x=>x.order_id===id&&['confirmed','packed','collect','assign','ready_for_pickup','deliver','pickup','fail','reschedule','delay','propose','accept','decline','wait'].includes(x.kind)).map(x=>({at:x.at,state:({collect:'out_for_delivery',deliver:'completed',pickup:'completed',fail:'failed',assign:'assigned',reschedule:'rescheduled',propose:'change',accept:'approved',decline:'rejected'})[x.kind]||x.kind,note:x.kind==='delay'?x.detail.note:''}));
  const issues=tickets.filter(x=>x.order_id===id);
  data.orders.push({...base,...(admin?contact:{phone:open?o.contact:null}),partner:open?o.partner:null,upi:admin&&pendingCash(o)?o.upi:null,
   proposal:o.status==='confirmed'?o.proposal:null,feedback:o.feedback,attention:!!(o.failed||o.proposal||issues.some(x=>x.state==='open')||o.upi&&pendingCash(o)),timeline,tickets:issues})
 }
 if(admin){
  data.partners=await db.all("SELECT u.user_id id,u.username AS name,coalesce(p.enabled,false) enabled FROM users u LEFT JOIN care_partners p USING(user_id) WHERE u.status='active' AND u.role IN ('customer','admin') ORDER BY enabled DESC,u.username");
  data.rules=await getRules(db);
  data.areas=(await db.all("SELECT delivery_area_id id,village_name AS name,pincode pin,road_distance_km km,fixed_fee fee,free_above free,is_active=1 enabled FROM delivery_areas ORDER BY village_name")).map(x=>({...x,min:data.rules.minimum[x.id]||0}));
  data.slots=await db.all('SELECT delivery_run_id id,run_time AS time,max_orders AS max FROM delivery_run_slots WHERE is_active=1 ORDER BY run_time');
  data.packs=(await catalog(db)).map(({id,name,mr,hi,size,price})=>({id,name,mr,hi,size,price}));
  data.reviews=await db.all(`SELECT 'p'||review_id AS key,p.product_name AS name,r.rating score,r.comment,r.owner_reply reply,r.status='hidden' AS hidden FROM reviews r JOIN products p USING(product_id) WHERE r.is_verified_purchase=1
   UNION ALL SELECT 's'||order_id,'#'||order_id,(feedback->>'service')::int,feedback->>'note',feedback->>'reply',coalesce((feedback->>'hidden')::boolean,false) FROM care_tasks WHERE feedback IS NOT NULL`);
  data.ratings=await db.get(`SELECT coalesce(round(avg((feedback->>'service')::int),1),0) service,coalesce(round(avg((feedback->>'delivery')::int),1),0) delivery FROM care_tasks WHERE feedback IS NOT NULL AND NOT coalesce((feedback->>'hidden')::boolean,false)`);
  Object.assign(data,await closing(db,day||today()))
 }
 return data
}
async function manage(db,u,a){
 const k=a.kind;
 if(k==='partner'){
  check(typeof a.on==='boolean'&&await db.get("SELECT 1 FROM users WHERE user_id=? AND role IN ('admin','customer') AND status='active'",[a.user]));
  if(!a.on)check(!await db.get("SELECT 1 FROM care_tasks JOIN orders USING(order_id) WHERE driver=? AND status IN ('packed','out_for_delivery')",[a.user]),'Reassign active jobs first|आधी कामे दुसऱ्याला द्या|पहले काम फिर सौंपें');
  await db.run('INSERT INTO care_partners(user_id,enabled) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled',[a.user,a.on]);
 }else if(k==='capacity'){
  const max=num(a.max,500,true);
  check((await db.run('UPDATE delivery_run_slots SET max_orders=? WHERE delivery_run_id=?',[max||null,a.run])).changes)
 }else if(['pause','holiday','area','zone'].includes(k)){
  const r=await getRules(db);
  if(k==='area'){
   const name=text(a.name,100),pin=text(a.pin,6),km=num(a.km,300),min=num(a.min),fee=a.fee==null||a.fee===''?null:num(a.fee),free=a.free==null||a.free===''?null:num(a.free);
   check(/^\d{6}$/.test(pin)&&km>0);
   const args=[name,pin,km,fee,free];
   const result=a.area?await db.get('UPDATE delivery_areas SET village_name=?,pincode=?,road_distance_km=?,fixed_fee=?,free_above=? WHERE delivery_area_id=? RETURNING delivery_area_id AS id',[...args,a.area]):await db.get('INSERT INTO delivery_areas(village_name,pincode,road_distance_km,fixed_fee,free_above) VALUES(?,?,?,?,?) RETURNING delivery_area_id AS id',args);
   check(result);r.minimum[result.id]=min
  }else{
   check(typeof a.on==='boolean');
   if(k==='pause')r.paused=a.on;
   if(k==='zone')check((await db.run('UPDATE delivery_areas SET is_active=? WHERE delivery_area_id=?',[a.on?1:0,a.area])).changes);
   if(k==='holiday'){check(validDay(a.date));r.holidays=r.holidays.filter(d=>d!==a.date);if(a.on){check(a.date>=today());r.holidays.push(a.date)}}
  }
  await db.run("INSERT INTO platform_settings(key,value) VALUES('dispatch_rules',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[JSON.stringify(r)])
 }else if(k==='expense'){
  check(validDay(a.day)&&a.day<=today()&&num(a.amount)>0);
  await db.run("INSERT INTO shop_records(token,actor,kind,business_day,amount,payload,fingerprint) VALUES(?,?,'expense',?,?,?,?)",[a.token,u,a.day,a.amount,JSON.stringify({note:text(a.note),source:'delivery'}),a.token])
 }else if(k==='settle'){
  const x=(await closing(db,a.day)).settlements.find(x=>x.id===a.driver);
  check(x&&x.cash===a.expected);
  const amount=num(a.received),note=amount!==x.cash?text(a.note):text(a.note||'OK');
  await db.run('INSERT INTO care_settlements(driver,day,received,note) VALUES(?,?,?,?) ON CONFLICT(driver,day) DO UPDATE SET received=excluded.received,note=excluded.note',[x.id,a.day,amount,note])
 }else if(k==='respond'||k==='moderate'){
  check(/^[ps]\d+$/.test(a.key));
  const hide=k==='moderate',v=hide?a.hide:text(a.note);
  if(hide)check(typeof v==='boolean');
  const id=Number(a.key.slice(1));
  const result=a.key[0]==='p'?await db.run('UPDATE reviews SET '+(hide?'status':'owner_reply')+'=? WHERE review_id=? AND is_verified_purchase=1',[hide?(v?'hidden':'approved'):v,id]):
   await db.run("UPDATE care_tasks SET feedback=feedback||?::jsonb WHERE order_id=? AND feedback IS NOT NULL",[JSON.stringify(hide?{hidden:v}:{reply:v}),id]);
  check(result.changes)
 }else check(false)
}

async function recalculate(db,o,a){
 check(o.status==='confirmed'&&pendingCash(o)&&o.payment_status==='pending'&&!Number(o.tax_amount)&&
 !await db.get("SELECT 1 FROM payments WHERE order_id=? UNION ALL SELECT 1 FROM supplier_payouts WHERE order_id=?",[o.order_id,o.order_id]),'Only unpaid standard COD bills can be revised|फक्त न भरलेले COD बिल बदलता येते|केवल बकाया COD में बदलाव करें');
 const lines=await getLines(db,o.order_id),old=lines.find(x=>x.id===a.line),qty=num(a.qty,99,true);
 check(old&&(qty||lines.length>1));
 const packs=await catalog(db),p=packs.find(x=>x.id===(qty?a.variant:old.variant));
 check((p||!qty)&&(!qty||p.stock+(old.variant===p.id?old.qty:0)>=qty)&&(!qty||!lines.some(x=>x.variant===p.id&&x.id!==old.id)));
 const price=!qty?0:p.id===old.variant?Number(old.price):p.price;
 check(!qty||price>0&&(qty!==old.qty||p.id!==old.variant));
 const subtotal=round(+o.subtotal_amount-Number(old.total)+qty*price);
 const shipping=o.fulfillment_method==='pickup'?0:(await calculateDeliveryCharge(db,{fulfillment_method:'delivery',delivery_area_id:o.delivery_area_id,pincode:o.delivery_pincode,subtotal,delivery_run:{delivery_run_id:o.delivery_run_id,date:o.delivery_run_date},revision:true})).shipping_fee;
 let off=0,profit=null,net=null;
 if(o.coupon_id){
  const c=await db.get('SELECT * FROM coupons WHERE coupon_id=?',[o.coupon_id]);
  const msg='Offer requirements must still be met|ऑफरच्या अटी पूर्ण करा|ऑफ़र की शर्तें पूरी करें';
  check(c&&subtotal>=+c.min_order_value,msg);
  if(c.promotion){
   const quoteRows=packs.map(x=>{const row=lines.find(i=>i.id!==old.id&&i.variant===x.id);return {...x,stock:999,quantity:row?row.qty:qty&&p.id===x.id?qty:0,price:row?Number(row.price):price}});
   const q=quote(c.promotion,quoteRows,false);check(q,msg);off=q.discount;profit=q.profit;net=q.net
  }else if(c.club_owner){
   const {config}=await require('./club').settings(db);
   off=+c.discount_value;
   let cost=0;
   for(const i of lines){if(i.id===old.id&&!qty)continue;const q=i.id===old.id?p:packs.find(x=>x.id===i.variant);check(q?.cost>0,msg);cost+=q.cost*(i.id===old.id?qty:i.qty)}
   check(subtotal>=config.min&&off*100<=subtotal*config.percent&&(subtotal-off)*(100-config.margin)>=cost*100,msg)
  }else check(false,'Keep the original coupon order or cancel and reorder|मूळ ऑर्डर ठेवा किंवा पुन्हा करा|मूल ऑर्डर रखें या फिर से करें')
 }
 const total=round(subtotal+shipping-off);check(total>0);
 const plan={line:old.id,variant:qty?p.id:old.variant,qty,price,subtotal,shipping,off,total,profit,net,
 text:old.qty+' × '+old.name+' '+old.size+' → '+(qty?qty+' × '+p.name+' '+p.size:'0')};
 return {plan,old}
}
async function revise(db,o,a,u){
 const {plan:p,old}=await recalculate(db,o,a),id=o.order_id;
 check(Object.entries(p).every(([k,v])=>v===a[k]),'Price or stock changed. Request a new proposal.|दर बदलला, नवीन प्रस्ताव घ्या|कीमत बदली, नया प्रस्ताव लें');
 const move=(variant,qty)=>qty?adjustInventory(db,{variant_id:variant,quantity:Math.abs(qty),actor_user_id:u,movement_type:qty>0?'ORDER_CANCELLATION_RESTOCK':'ORDER_SALE',notes:'Revision #'+o.order_number,skipTransaction:true}):null;
 if(p.variant!==old.variant){await move(old.variant,old.qty);await move(p.variant,-p.qty)}
 else await move(old.variant,old.qty-p.qty);
 if(!p.qty)await db.run('DELETE FROM order_items WHERE order_item_id=?',[old.id]);
 else {
  const line=await db.get(`SELECT p.supplier_id,p.product_name,p.product_name_mr,p.image_url,v.size,v.color,v.sku,coalesce(v.cost_override,p.cost_price) AS cost FROM product_variants v JOIN products p USING(product_id) WHERE v.variant_id=?`,[p.variant]);
  const {supplier_id,cost,...snapshot}=line;
  await db.run('UPDATE order_items SET variant_id=?,quantity=?,unit_price=?,line_total=?,product_snapshot=?,supplier_id=? WHERE order_item_id=?',[p.variant,p.qty,p.price,round(p.price*p.qty),JSON.stringify(snapshot),supplier_id,old.id]);
  if(p.variant!==old.variant)await db.run('INSERT INTO shop_order_cost(item,cost) VALUES(?,?) ON CONFLICT(item) DO UPDATE SET cost=excluded.cost',[old.id,cost])
 }
 await db.run('UPDATE orders SET subtotal_amount=?,shipping_amount=?,discount_amount=?,total_amount=?,updated_at=now() WHERE order_id=?',[p.subtotal,p.shipping,p.off,p.total,id]);
 if(o.coupon_id)await db.run('UPDATE coupon_redemptions SET discount_amount=?,promoted_profit=?,promoted_net=? WHERE order_id=?',[p.off,p.profit,p.net,id]);
 await db.run(`UPDATE club_events SET earn=CASE WHEN earn=0 OR ?::numeric<(config->>'min')::numeric THEN 0 ELSE floor(?::numeric*(config->>'rate')::numeric/100)::int END,bonus=CASE WHEN ?::numeric<(config->>'min')::numeric THEN 0 ELSE bonus END FROM club_settings WHERE order_id=?`,[p.subtotal-p.off,p.subtotal-p.off,p.subtotal-p.off,id]);
 await db.run("UPDATE care_tasks SET proposal=NULL, checked='[]' WHERE order_id=?",[id])
}
async function support(db,o,u,admin,a){
 const id=o.order_id,mine=o.user_id===u,k=a.kind;
 if(k==='ticket'){
  check(mine&&['missing','wrong','damage','expiry','quality','payment','delivery'].includes(a.issue));
  await db.run('INSERT INTO care_tickets(order_id,issue,log) VALUES(?,?,?)',[id,a.issue,JSON.stringify([{at:time(),by:'#'+u,kind:'open',note:text(a.note)}])]);return
 }
 if(['reply','resolve'].includes(k)){
  const x=await db.get("SELECT * FROM care_tickets WHERE id=? AND order_id=? AND state='open' FOR UPDATE",[a.ticket,id]);
  check(x&&(admin||mine));const note=text(a.note),entry={at:time(),by:admin?'HariOm':'#'+u,note,kind:k==='reply'?'':a.result};
  let state='open',ref=null;
  if(k==='resolve'){
   check(admin&&['resolved','replacement','credit','refund'].includes(a.result));
   state='resolved';
   if(['credit','refund'].includes(a.result)){
    const amount=num(a.amount);
    check(amount>0&&['paid','partially_refunded'].includes(o.payment_status)&&o.payment_mode!=='udhari');
    const pay=await db.get("SELECT payment_id,amount FROM payments WHERE order_id=? AND status='completed' ORDER BY payment_id LIMIT 1 FOR UPDATE",[id]);check(pay);
    const r=await db.get("SELECT coalesce(sum(amount),0) AS used FROM refunds WHERE payment_id=? AND status IN ('requested','approved','processing','completed')",[pay.payment_id]);
    check(round(+r.used+amount)<=Math.min(+pay.amount,+o.total_amount)&&!await db.get("SELECT 1 FROM refunds WHERE payment_id=? AND status IN ('requested','approved','processing')",[pay.payment_id]));
    const key='care-'+x.id;
    ref=a.result==='refund'?text(a.ref,80):'credit-'+x.id;
    if(a.result==='credit')await db.run("INSERT INTO wallet_transactions(user_id,type,amount,reference_id,idempotency_key) VALUES(?,'refund',?,?,?)",[o.user_id,amount,key,key]);
    await db.run("INSERT INTO refunds(payment_id,amount,reason,status,idempotency_key,admin_notes) VALUES(?,?,?,'completed',?,?)",[pay.payment_id,amount,note,key,ref]);
    await db.run("UPDATE orders SET payment_status=?,updated_at=now() WHERE order_id=?",[round(+r.used+amount)>=+o.total_amount?'refunded':'partially_refunded',id]);entry.amount=amount
   }
  }
  await db.run('UPDATE care_tickets SET state=?,ref=?,log=log||?::jsonb WHERE id=?',[state,ref,JSON.stringify([entry]),x.id]);return
 }
 check(mine&&o.status==='completed');
 const stars=v=>{check(num(v,5,true)>=1);return +v};
 if(k==='rate'){
  check(!o.feedback);await db.run('UPDATE care_tasks SET feedback=? WHERE order_id=?',[JSON.stringify({service:stars(a.service),delivery:o.fulfillment_method==='delivery'?stars(a.delivery):null,note:a.note?text(a.note):''}),id])
 }else{
  check(k==='product');
  const x=(await getLines(db,id)).find(i=>i.id===a.line);
  check(x&&!x.review);
  await db.run("INSERT INTO reviews(product_id,user_id,order_item_id,rating,comment,is_verified_purchase,status) VALUES(?,?,?,?,?,1,'approved')",[x.product,u,x.id,stars(a.rating),a.note?text(a.note):null])
 }
}
async function pay(db,o,method,ref){
 const id=o.order_id;
 check(pendingCash(o)&&!await db.get("SELECT 1 FROM payments WHERE order_id=? AND status='completed'",[id]));
 const row=await db.get("INSERT INTO payments(order_id,payment_method,status,amount,transaction_reference,idempotency_key) VALUES(?,?,'completed',?,?,?) RETURNING payment_id",[id,method,o.total_amount,ref,'cod-collect-'+id]);
 await db.run("INSERT INTO payment_events(payment_id,previous_state,new_state,actor,metadata) VALUES(?,NULL,'completed','system',?)",[row.payment_id,JSON.stringify({source:'handover'})]);
 await db.run("UPDATE orders SET payment_status='paid',payment_method=?,updated_at=now() WHERE order_id=?",[method,id])
}
const digest=(id,code)=>createHmac('sha256',process.env.JWT_SECRET).update(id+':'+code).digest('hex');
async function action(db,u,admin,a){
 const k=a.kind,id=a.id;
 check(typeof a.token==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(a.token));
 const existing=await db.get('SELECT actor,kind FROM care_actions WHERE token=?',[a.token]);
 if(existing){check(existing.actor===u&&existing.kind===k&&k!=='invalid');return {ok:true}}
 const audit=(kind,detail)=>db.run('INSERT INTO care_actions(actor,kind,token,order_id,detail) VALUES(?,?,?,?,?)',[u,kind,a.token,id||null,JSON.stringify(detail)]);
 if(!id){
  check(admin);await manage(db,u,a);await audit(k,a);return {ok:true}
 }
 check(Number.isInteger(id));
 const o=await db.get(orderSQL+' WHERE o.order_id=? FOR UPDATE OF o',[id]);
 check(o&&version(o)===a.version);
 const mine=o.user_id===u,driver=o.driver===u&&!!await db.get('SELECT 1 FROM care_partners WHERE user_id=? AND enabled',[u]);
 check(mine||admin||driver);
 await db.run('INSERT INTO care_tasks(order_id) VALUES(?) ON CONFLICT DO NOTHING',[id]);
 const update=(sql,args=[])=>db.run('UPDATE care_tasks SET '+sql+' WHERE order_id=?',[...args,id]);
 const transit=async state=>{
  check(allowedStatuses(o).includes(state));
  await db.get("SELECT set_config('hariom.handover',?,true)",[String(id)]);
  await db.run("UPDATE orders SET status=?,updated_at=now(),delivered_at=CASE WHEN ?='completed' THEN now() ELSE delivered_at END WHERE order_id=?",[state,state,id]);
  await db.run('INSERT INTO order_events(order_id,status,message) VALUES(?,?,?)',[id,state,'HariOm · '+state])
 };
 const delivery=o.fulfillment_method==='delivery',road=delivery&&o.status==='out_for_delivery',live=road&&!o.failed;
 let result={ok:true};
 const detail={...a};delete detail.pin;delete detail.token;
 if(['reply','ticket','resolve','rate','product'].includes(k))await support(db,o,u,admin,a);
 else if(k==='propose'||k==='wait'){
  check(admin&&!o.proposal&&o.status==='confirmed');
  if(k==='propose'){const {plan}=await recalculate(db,o,a);await update('proposal=?',[JSON.stringify(plan)]);detail.plan=plan}
 }else if(k==='decline'||k==='accept'){
  check((mine||admin)&&o.proposal&&o.status==='confirmed');
  if(k==='accept'){check(mine);await revise(db,o,o.proposal,u)}else await update('proposal=NULL')
 }else if(k==='check'){
  check(admin&&!o.proposal&&o.status==='confirmed'&&(await getLines(db,id)).some(x=>x.id===a.line));
  const items=new Set(o.checked||[]);if(items.has(a.line))items.delete(a.line);else items.add(a.line);
  await update('checked=?',[JSON.stringify([...items])])
 }else if(['confirmed','packed','ready_for_pickup','pickup'].includes(k)){
  check(admin&&!o.proposal);
  if(k==='packed'){const all=await getLines(db,id);check(all.length&&all.every(x=>o.checked?.includes(x.id)))}
  if(k==='pickup'){check(!delivery);if(pendingCash(o))await pay(db,o,'COD','PICKUP-'+id)}
  await transit(k==='pickup'?'completed':k);
 }else if(k==='assign'){
  check(admin&&delivery&&['packed','out_for_delivery'].includes(o.status)&&a.driver!==o.user_id&&await db.get("SELECT 1 FROM care_partners p JOIN users u USING(user_id) WHERE p.enabled AND p.user_id=? AND u.status='active'",[a.driver]));
  await update('driver=?,pin=NULL,expires=NULL',[a.driver])
 }else if(k==='delay'){
  check(admin&&delivery&&['packed','out_for_delivery'].includes(o.status));text(a.note)
 }else if(k==='reschedule'){
  check((admin||mine)&&delivery&&!o.proposal&&(['pending','confirmed','packed'].includes(o.status)||road&&o.failed));
  const slot=(await getDeliveryRunOptions(db)).find(x=>x.available&&x.delivery_run_id===a.run&&x.date===a.date);check(slot);
  await db.run("UPDATE orders SET delivery_run_id=?,delivery_run_date=?,delivery_run_time=?,status=?,updated_at=now() WHERE order_id=?",[a.run,slot.date,slot.time,road?'packed':o.status,id]);
  await update('failed=false,pin=NULL,expires=NULL')
 }else if(k==='collect'){
  check(driver&&delivery&&o.status==='packed'&&!o.failed);await transit('out_for_delivery')
 }else if(k==='fail'){
  check(driver&&live&&!o.upi);text(a.note);await update('failed=true,pin=NULL,expires=NULL')
 }else if(k==='issue'){
  check(mine&&live&&o.driver);
  const code=String(randomInt(100000,1000000));
  const r=await db.run("UPDATE care_tasks SET pin=?,expires=now()+interval '15 minutes',issued=now(),attempts=CASE WHEN issued IS NULL OR issued<now()-interval '15 minutes' THEN 0 ELSE attempts END WHERE order_id=? AND (issued IS NULL OR issued<now()-interval '15 minutes' OR (issued<now()-interval '30 seconds' AND attempts<5))",[digest(id,code),id]);
  check(r.changes,'Wait 30 seconds. After 5 failures wait 15 minutes.|३० सेकंद थांबा. ५ चुका झाल्यास १५ मिनिटे थांबा.|३० सेकंड रुकें। ५ गलत प्रयास पर १५ मिनट रुकें।');result.code=code
 }else if(k==='upi'){
  check(driver&&live&&pendingCash(o)&&!o.upi);
  const ref=text(a.ref,64).toUpperCase();check(/^[A-Z0-9-]{6,64}$/.test(ref)&&!await db.get("SELECT 1 FROM shop_records WHERE kind='sale' AND lower(ref)=lower(?) UNION ALL SELECT 1 FROM payments WHERE lower(transaction_reference)=lower(?)",[ref,ref]));await update('upi=?',[ref])
 }else if(k==='verify'||k==='rejectUpi'){
  check(admin&&pendingCash(o)&&live&&o.upi&&a.ref===o.upi);
  if(k==='verify'){await pay(db,o,'UPI',o.upi);await update("channel='upi',collected=?", [o.total_amount])}
  else await update('upi=NULL')
 }else if(k==='deliver'){
  check(driver&&live&&(!o.upi||!pendingCash(o)));
  const row=await db.get('SELECT pin FROM care_tasks WHERE order_id=? AND expires>now() AND attempts<5',[id]);
  const bad='Code incorrect or expired|चुकीचा किंवा कालबाह्य कोड|गलत या समाप्त कोड';
  check(row?.pin,bad);
  if(row.pin!==digest(id,String(a.pin))){
   await update('attempts=attempts+1');await audit('invalid',{});return {error:bad}
  }
  check(num(a.amount)=== (pendingCash(o)?+o.total_amount:0));
  if(pendingCash(o)){await pay(db,o,'COD','DELIVERY-'+id);await update("channel='cash',collected=?",[o.total_amount])}
  await update('settled_day=?,pin=NULL,expires=NULL',[today()]);await transit('completed')
 }else check(false);
 await audit(k,detail);
 if(k!=='issue')await update('version=version+1');
 const labels={confirmed:'Confirmed · मंजूर · पुष्टि',packed:'Packed · पॅक केले · पैक किया',ready_for_pickup:'Ready · तयार · तैयार',collect:'On the way · वाटेत · रास्ते में',pickup:'Completed · पूर्ण · पूरा',deliver:'Delivered · वितरित · पहुँचाया',delay:'Delay · उशीर · देरी',fail:'Delivery failed · वितरण अयशस्वी · डिलीवरी असफल',reschedule:'Rescheduled · वेळ बदलली · समय बदला',propose:'Review change · बदल पाहा · बदलाव देखें',wait:'Waiting for stock · मालाची प्रतीक्षा · स्टॉक की प्रतीक्षा',reply:'Reply · उत्तर · उत्तर',resolve:'Resolution · निकाल · समाधान'};
 if(labels[k]&&o.user_id)await createNotification(db,{user_id:o.user_id,type:'order_update',title:labels[k],message:o.order_number+(k==='delay'?' · '+a.note:''),metadata:{order_id:id},event_key:'care:'+a.token});
 return result
}
module.exports={snapshot,action,closing,recalculate};

