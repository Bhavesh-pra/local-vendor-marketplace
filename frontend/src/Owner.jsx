import {translateOwner} from './ownerWords';
import {useCallback,useEffect,useState} from 'react';
import {Box,Label,Button,Field} from './shoppingUI';
import {api,uuid,read,store,share,print,pdf,upload,download} from './counterFiles';
import {Camera} from './ownerKit';

const money=n=>n==null?'—':'₹'+Number(n).toFixed(2);
const title=p=>p.name+' · '+p.size;
const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const paper=text=>'<html><meta charset="utf-8"><style>@page{margin:5mm}body{font:13px monospace;white-space:pre-wrap;overflow-wrap:anywhere}</style><body>'+escape(text)+'</body></html>';
const total=lines=>lines.reduce((n,x)=>n+Math.round(+x.price*100)*Number(x.qty),0)/100;
function receipt(b){return ['HARIOM KIRANA · KASHELE',b.pending?'PENDING SYNC · '+b.key:'Bill #'+b.number,b.date,b.method,...b.lines.map(x=>title(x)+'\n'+x.qty+' × '+money(x.price)+'   '+money(x.qty*x.price)),'Total '+money(total(b.lines)),b.method==='udhari'?'Due '+b.due:'Payment recorded','Thank you · धन्यवाद'].join('\n')}
const tabs=['Overview','POS','Stock','Purchases','Suppliers','Expenses','Orders','Udhari','Reports','Bills'];
const nextStatus=o=>({placed:'confirmed',pending:'confirmed',confirmed:'packed',packed:o.method==='pickup'?'ready_for_pickup':'out_for_delivery',out_for_delivery:'completed',ready_for_pickup:'completed'})[o.status];

export function Owner({userId,back,promos,club,care,language='en'}){
 const tr=translateOwner(language);
 const [tab,page]=useState('Overview'),[data,set]=useState(null),[days,period]=useState(1);
 const [query,search]=useState(''),[form,fields]=useState({}),[lines,basket]=useState([]),[buy,receive]=useState([]);
 const [method,pay]=useState('cash'),[ticket,show]=useState(null),[preview,review]=useState(null);
 const [busy,wait]=useState(false),[note,say]=useState(''),[confirm,ask]=useState(null);
 const [queue,pending]=useState([]),[issue,warn]=useState('');
 const online=!!data&&!data.cached;
 const [operations]=useState(()=>{
   let locked=false,syncing=false,request=0;
   return {
     next:()=>++request,currentRequest:()=>request,
     busy:()=>locked,setBusy:v=>{locked=v},
     syncing:()=>syncing,setSyncing:v=>{syncing=v}
   }
 });
 const key='kirana-owner-'+userId;
 const load=useCallback(async()=>{
   const id=operations.next();
   try{
    const {data:d}=await api.get('/admin/shop',{params:{days}});
    if(id!==operations.currentRequest())return;
    set(d);store(key+'-packs',d.packs.map(({id,name,size,price,barcode,available,stock})=>({id,name,size,price,barcode,available,stock})));
   }catch(e){
    if(id!==operations.currentRequest())return;
    if(e.response){set(null);say('Could not load owner data. Check your access and refresh.');return}
    const packs=read(key+'-packs');set(packs?{packs,cached:true}:null);say('Offline · cached packs only. Cash sales will queue.');
   }
 },[days,key,operations]);
 const sync=useCallback(async()=>{
   if(operations.syncing())return;
   operations.setSyncing(true);
   try{
    const rows=read(key)||[];pending(rows);
    for(const b of rows){
      try{
       const {data:r}=await api.post('/admin/shop',b);
       const remaining=(read(key)||[]).filter(x=>x.key!==b.key);
       store(key,remaining);pending(remaining);warn('');
       show(last=>last?.key===b.key?r.bill:last);
       await load();
      }catch(e){warn((e.response?.data?.message||'Waiting for connection')+' · '+b.key.slice(0,8));break}
    }
   }catch{warn('Storage unavailable. Check the saved bills before continuing.')}
   finally{operations.setSyncing(false)}
 },[key,load,operations]);
 useEffect(()=>{load();sync();const timer=setInterval(()=>{if((read(key)||[]).length)sync()},25000);return()=>clearInterval(timer)},[load,sync,key]);
 function isSyncing(){return operations.syncing()}
 async function action(fn){
   if(operations.busy())return;
   operations.setBusy(true);wait(true);say('');
   try{await fn()}catch(e){say(e.response?.data?.message||e.message||'Could not complete this action.')}
   finally{operations.setBusy(false);wait(false)}
 }
 async function save(op){
   if(op.kind==='sale'){
     if(!op.lines.length||op.lines.some(x=>!Number.isInteger(x.qty)||x.qty<1||x.qty>9999||x.qty>stock(packs.find(y=>y.id===x.id)||{available:0})))throw Error('Check quantities and available stock.');
     if(op.method==='udhari'&&(!op.customer||!op.due||op.due<today()))throw Error('Check customer and due date.');
     if(op.method!=='cash'&&!online)throw Error('Connect before recording UPI or credit.');
     store(key,[...(read(key)||[]),op]);pending(read(key));show({...op,pending:true});basket([]);fields({});ask(null);pay('cash');await sync();return;
   }
   if(op.kind==='order')await api.patch('/admin/orders/'+op.id+'/status',{status:op.status});
   else await api.post('/admin/shop',op);
   if(op.kind==='purchase')receive([]);
   fields({});review(null);ask(null);say('Saved');await load();
 }
 const button=(s,fn,on=false,off=false)=><Button title={tr(s)} active={on} disabled={busy||off} action={()=>action(fn)}/>;
 const field=(k,label,def='')=><Box><Label>{tr(label)}</Label><Field value={String(form[k]??def)} change={v=>{fields(f=>({...f,[k]:v}));ask(null)}} placeholder={tr(label)}/></Box>;
 const prepare=(label,payload,disabled=false)=>confirm?.label===label?<Box card><Label strong>{tr('Confirm')} · {label}</Label><Box row>{button('Confirm',()=>save(confirm.payload),true)}{button('Cancel',()=>ask(null))}</Box></Box>:button(label,()=>ask({label,payload:{...payload,owner:userId,key:uuid()}}),true,disabled);
 const goto=k=>{page(k);search('');fields({});ask(null);review(null);say('');show(null)};
 const d=data||{},packs=d.packs||[],stock=p=>Math.max(0,p.available-queue.reduce((n,b)=>n+b.lines.filter(l=>l.id===p.id).reduce((a,l)=>a+l.qty,0),0));
 const filtered=packs.filter(p=>(title(p)+' '+(p.barcode||'')).toLowerCase().includes(query.trim().toLowerCase()));
 const add=(p,purchase=false)=>{
   const list=purchase?buy:lines,found=list.find(x=>x.id===p.id);
   if(!purchase&&stock(p)<=(found?.qty||0)){say('Insufficient available stock');return}
   const change=purchase?receive:basket;
   change(found?list.map(x=>x.id===p.id?{...x,qty:x.qty+1}:x):[...list,{id:p.id,name:p.name,size:p.size,price:p.price,qty:1,...(purchase?{cost:p.cost||'',batch:'',expiry:''}:{})}]);
   ask(null);show(null);search('');say('');
 };
 function scan(code){
   const matches=packs.filter(p=>p.barcode&&p.barcode===code.trim());
   if(matches.length!==1){say('Unknown or ambiguous barcode · '+code);search(code);return}
   if(tab==='Stock'){search(code);fields({});ask(null)}else add(matches[0],tab==='Purchases')
 }
 const finder=<Box><Camera scan={scan}/><Field placeholder={tr("Search product or barcode")} value={query} change={search}/><Box row>
 {filtered.slice(0,10).map(p=><Button key={p.id} title={title(p)+' · '+money(p.price)+' · '+stock(p)} disabled={busy} action={()=>tab==='Stock'?(fields({id:p.id}),ask(null)):add(p,tab==='Purchases')}/>)}
 </Box>{filtered.length>10&&<Label>Refine your search · {filtered.length} packs</Label>}</Box>;
 const p=packs.find(x=>x.id===form.id);
 function rows(list,change,purchase=false){return list.map(x=>{
 const update=(k,v)=>{change(list.map(y=>y.id===x.id?{...y,[k]:v}:y));ask(null)};
 return <Box card key={x.id}><Label strong>{title(x)} · {money((purchase?x.cost:x.price)*x.qty)}</Label>
 <Box row>{button('−',()=>update('qty',x.qty-1),false,x.qty<=1)}<Label>{x.qty}</Label>{button('+',()=>update('qty',x.qty+1),false,!purchase&&x.qty>=stock(packs.find(y=>y.id===x.id)||{available:0}))}{button('Remove',()=>{change(list.filter(y=>y.id!==x.id));ask(null)})}</Box>
 {purchase&&['cost','batch','expiry','qty'].map((k,i)=><Box key={k}><Label>{['Unit cost ₹','Batch number','Expiry YYYY-MM-DD','Packs received'][i]}</Label><Field placeholder={k} value={String(x[k])} change={v=>update(k,k==='qty'?Number(v):v)}/></Box>)}
 </Box>})}
 const stats=d.stats||{};
 const metrics=Object.entries(stats).map(([k,v])=>tr(k)+'   '+money(v));
 const report=['HariOm Kirana · '+days+' days through '+(d.date||today()),...metrics,...packs.map(x=>title(x)+' · sold '+x.sold+' · stock '+x.stock+' · gross '+money(x.profit))].join('\n');
 const receiptBox=ticket&&<Box card><Label>{receipt(ticket)}</Label><Box row>{button('Print',()=>print(paper(receipt(ticket))))}{button('PDF',()=>pdf(paper(receipt(ticket))))}{button('Share · WhatsApp',()=>share(receipt(ticket)))}</Box></Box>;
 const alerts=packs.filter(x=>x.available<=x.level);
 const credits=(d.customers||[]).filter(x=>x.enabled);
 const choose=(k,items)=><Box row>{items.map(x=><Button key={x.id} title={x.name} active={form[k]===x.id} action={()=>{fields({...form,[k]:x.id});ask(null)}}/>)}</Box>;
 const now=d.date||today();
 return <Box><Box row>{button('‹ Store',back)}{button('Refresh',async()=>{await load();await sync()})}{button('Promotions',promos)}{button('Customers & rewards',club)}{button('Deliveries & help',care,true)}</Box>
 <Label heading>Owner · HariOm</Label>
 <Box row>{tabs.map(k=><Button key={k} active={tab===k} title={tr(k)} disabled={busy} action={()=>goto(k)}/>)}</Box>
 {busy&&<Label>Saving…</Label>}{!!note&&<Label warn>{note}</Label>}
 {!!queue.length&&<Box card><Label warn>{queue.length} pending · {issue}</Label>
 {queue.map(b=><Box key={b.key}><Label>{b.key.slice(0,8)} · {b.method} · {money(total(b.lines))}</Label>
 <Box row>{button('Review',()=>{page('Bills');show({...b,pending:true})})}
 {confirm?.discard===b.key?button('Confirm discard after reconciliation',async()=>{if(isSyncing())return;const rest=read(key).filter(x=>x.key!==b.key);store(key,rest);pending(rest);ask(null);show(null);await load()}):button('Discard',()=>ask({discard:b.key}))}</Box></Box>)}
 {button('Sync bills',sync)}</Box>}
 {tab==='POS'&&data&&<Box>{receiptBox}{finder}{rows(lines,basket)}
 <Label heading>{money(total(lines))}</Label>
 <Box row>{['cash','upi','udhari'].map(m=><Button key={m} title={m.toUpperCase()} active={method===m} disabled={!online&&m!=='cash'} action={()=>{pay(m);ask(null)}}/>)}</Box>
 {method==='udhari'&&<Box><Label>Approved customer</Label>{choose('customer',credits)}{field('due','Due YYYY-MM-DD')}</Box>}
 {field('member','Member code (optional)')}
 {method==='upi'&&field('ref','Verified UPI transaction reference')}
 {prepare((method==='udhari'?'Charge approved account':method==='upi'?'I verified UPI receipt':'Cash received')+' · '+money(total(lines)),{kind:'sale',member:form.member?.trim()||undefined,method,date:today(),lines,ref:method==='upi'?form.ref:undefined,customer:method==='udhari'?form.customer:undefined,due:method==='udhari'?form.due:undefined},!lines.length||(method==='upi'&&!form.ref?.trim())||(method==='udhari'&&(!form.customer||!form.due)))}
 </Box>}
 {tab==='Bills'&&<Box>{receiptBox}{d.bills?.map(b=><Button key={b.key} title={'#'+b.number+' · '+b.date+' · '+b.method+' · '+money(total(b.lines))} action={()=>show(b)}/>)}</Box>}
 {online&&<Box>
 {['Overview','Reports'].includes(tab)&&<Box>
 <Box row>{[1,7,30].map((n,i)=><Button key={n} title={tr(['Today','7 days','30 days'][i])} active={days===n} action={()=>period(n)}/>)}</Box>
 <Label>{days} days through {now} · IST</Label>
 <Box card>{metrics.map(s=><Label strong key={s}>{s}</Label>)}<Label>— means missing cost data. Profit excludes delivery and tax.</Label></Box>
 {button('Excel report',async()=>download((await api.get('/admin/shop/sheet?days='+days)).data.file,'Kirana-report'))}
 {button('PDF report',()=>pdf(paper(report)))}
 </Box>}
 {tab==='Overview'&&<Box>
 <Label strong>{tr('Low stock')} · {alerts.length}</Label>{alerts.map(x=><Label key={x.id}>{title(x)} · {x.available} left · order {x.restock}</Label>)}
 <Label strong>{tr('Expiry within 30 days')}</Label>{d.lots.filter(x=>x.days<=30).map(x=><Label warn key={x.id}>{x.name} · {x.batch} · {x.qty} · {x.expiry}</Label>)}
 </Box>}
 {tab==='Reports'&&packs.map(x=><Box card key={x.id}><Label strong>{title(x)}</Label><Label>Sold {x.sold} · Revenue {money(x.sales)} · Gross {money(x.profit)} · {x.margin==null?'—':x.margin+'%'}</Label><Label>Stock {x.stock} · {x.days??'—'} days left · Restock {x.restock}</Label></Box>)}

 {tab==='Stock'&&<Box>{finder}
 {p&&<Box card><Label strong>{title(p)} · {p.stock} packs</Label>
 {field('name','Product name · all sizes',p.name)}{field('price','Selling price ₹',p.price)}{field('cost','Cost per pack ₹',p.cost||'')}{field('barcode','Barcode',p.barcode||'')}{field('level','Reorder at',p.level)}
 {prepare('Save pack',{kind:'edit',items:[{...p,...form}]})}
 <Label strong>{tr('Record stock change')}</Label>
 {choose('reason',['damaged','expired','missing','found'].map(id=>({id,name:id})))}
 {field('qty','Quantity')}{field('note','Reason or reference')}
 <Label>Batch for loss</Label>{choose('lot',[{id:0,name:'Unbatched'},...d.lots.filter(x=>x.pack===p.id).map(x=>({id:x.id,name:x.batch+' · '+x.expiry+' · '+x.qty}))])}
 {prepare('Adjust stock',{kind:'adjust',id:p.id,qty:form.qty,reason:form.reason,note:form.note,lot:form.lot||0},!form.reason)}
 {d.moves.filter(x=>x.pack===p.id).map(x=><Label key={x.id}>{x.date} · {x.kind} · {x.qty} · {x.note}</Label>)}
 </Box>}
 {button('Download Excel template',async()=>download((await api.get('/admin/shop/sheet?template=1')).data.file,'Kirana-packs'))}
 {button('Preview Excel changes',async()=>{const file=await upload();if(file){const {data:r}=await api.post('/admin/shop/sheet',{file});review(r.items);ask(null)}})}
 {preview&&<Box>{preview.map(x=><Label key={x.id}>{x.name} · {x.size} · {money(x.price)} · cost {money(x.cost)} · {x.barcode} · reorder {x.level}</Label>)}
 {prepare('Apply '+preview.length+' changes',{kind:'edit',items:preview},!preview.length)}</Box>}
 </Box>}
 {tab==='Purchases'&&<Box><Label strong>{tr('Goods received')}</Label>{choose('supplier',d.suppliers)}
 {field('invoice','Invoice number')}{field('date','Invoice date YYYY-MM-DD',now)}{finder}{rows(buy,receive,true)}
 {field('paid','Amount paid ₹','0')}
 {prepare('Receive stock · '+money(buy.reduce((n,x)=>n+x.qty*x.cost,0)),{kind:'purchase',supplier:form.supplier,invoice:form.invoice,date:form.date||now,paid:form.paid||0,lines:buy},!buy.length||!form.supplier)}
 <Label strong>{tr('Compare purchase prices')}</Label>
 {d.purchases.flatMap(b=>b.lines.filter(x=>title(x).toLowerCase().includes(query.toLowerCase())).map(x=><Label key={b.key+'-'+x.id}>{title(x)} · {b.name} · {b.date} · #{b.invoice} · {x.qty} × {money(x.cost)}</Label>))}
 </Box>}
 {tab==='Suppliers'&&<Box>{d.suppliers.map(x=><Box card key={x.id}><Label strong>{x.name} · due {money(x.due)}</Label><Label>{x.phone} · {x.address}</Label>
 <Box row>{button('Edit contact',()=>{fields({id:x.id,name:x.name,phone:x.phone,address:x.address});ask(null)})}{button('Pay supplier',()=>{fields({supplier:x.id});ask(null)},form.supplier===x.id,x.due<=0)}</Box>
 {form.supplier===x.id&&<Box>{field('amount','Paid ₹')}{field('note','Payment reference')}{prepare('Record payment to '+x.name,{kind:'payment',...form})}</Box>}
 </Box>)}
 {field('name','Supplier name')}{field('phone','Phone')}{field('address','Address')}
 {prepare(form.id?'Update supplier':'Add supplier',{kind:'supplier',id:form.id,name:form.name,phone:form.phone,address:form.address})}
 {d.payments.map(x=><Label key={x.key}>{x.date} · {x.name} · {money(x.amount)} · {x.note}</Label>)}
 </Box>}
 {tab==='Expenses'&&<Box>{field('note','Expense description')}{field('date','Date YYYY-MM-DD',now)}{field('amount','Amount ₹')}
 {prepare('Record expense',{kind:'expense',...form,date:form.date||now})}
 {d.expenses.map(x=><Label key={x.key}>{x.date} · {x.note} · {money(x.amount)}</Label>)}
 </Box>}
 {tab==='Orders'&&d.orders.map(o=><Box card key={o.id}><Label strong>{o.number} · {o.status} · {money(o.total)}</Label>
 <Label>{o.name} · {o.phone} · {o.method} · {o.payment}</Label><Label>{o.address}</Label><Label>{o.items}</Label>
 {o.method==='delivery'?button('Deliveries & help',care):nextStatus(o)&&prepare(o.number+' → '+nextStatus(o),{kind:'order',id:o.id,status:nextStatus(o)})}
 </Box>)}
 {tab==='Udhari'&&<Box>
 {d.customers.map(c=><Box card key={c.id}><Label strong>{c.name} · {money(c.balance)}</Label><Label>{c.phone} · {c.enabled?'Approved':'Paused'}</Label>
 {button('Record repayment',()=>{fields({customer:c.id});ask(null)},form.customer===c.id,c.balance<=0)}
 {form.customer===c.id&&<Box>{field('amount','Repayment ₹')}{field('note','Receipt reference')}{prepare('Credit '+c.name,{kind:'credit',...form})}</Box>}
 </Box>)}
 {field('name','New customer')}{field('phone','Phone')}{prepare('Add approved Udhari customer',{kind:'customer',name:form.name,phone:form.phone})}
 </Box>}
 </Box>}
 {!online&&!['POS','Bills'].includes(tab)&&<Label>Connect to load live operations.</Label>}
 {!!note&&<Label warn>{note}</Label>}
 </Box>;
}


