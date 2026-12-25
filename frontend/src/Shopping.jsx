import {useCallback,useEffect,useRef,useState} from 'react';
import api from './lib/axios';
import {Box,Label,Button,Field} from './shoppingUI';
import {shoppingText} from './shoppingText';

const money = n => '₹' + Number(n.toFixed(2));
const keyOf = p => ({id:p.id,qty:1,price:p.price,size:p.size,name:p.name});
export function Shopping({language,order,pack,openCart,back,onAdded}) {
  const t=shoppingText(language);
  const [data,setData]=useState(null);
  const [section,select]=useState(pack?'favorites':'orders');
  const [list,setList]=useState(0);
  const [orderId,setOrder]=useState(Number(order));
  const [name,setName]=useState('');
  const [picker,pick]=useState(!!pack);
  const [confirm,ask]=useState(false);
  const [message,say]=useState('');
  const [busy,setBusy]=useState(false);
  const request=useShoppingRequest(setData,setBusy,say,onAdded);
  const button=(title,action,active=false,disabled=false,label=title)=>
    <Button title={title} action={action} active={active} disabled={disabled||busy} label={label}/>;
  const failed=message==='error'||message==='stale';
  const status=<Box row>
    {message!==''&&<Label warn={failed}>{t[message]}</Label>}
    {busy&&<Label>{t.loading}</Label>}
    {failed&&button(t.retry,()=>request('get'))}
    {message==='added'&&button(t.cart,openCart,true)}
  </Box>;
  if(!data)return <Box>{button(t.back,back)}{status}</Box>;
  const {favorites,lists,orders,frequent,packs,revision}=data;
  const byId=new Map(packs.map(p=>[p.id,p]));
  const current=orderId ? orders.find(o=>o.id===orderId) : orders[0];
  const index=Math.min(list,Math.max(lists.length-1,0));
  const saved=section==='favorites'||section==='lists';
  const items=({favorites,lists:lists[index]?.items,orders:current?.items,frequent})[section]||[];
  const display=p=>p[language]||p.name;
  const save=(changes,after)=>request('put',{revision,lists,favorites,...changes},after);
  const replace=next=>section==='favorites'?save({favorites:next}):save({lists:lists.map((l,i)=>i===index?{...l,items:next}:l)});
  function create(){
    const title=name.trim();
    if(!title)return;
    if(lists.some(l=>l.name.toLowerCase()===title.toLowerCase())){say('duplicate');return;}
    save({lists:[...lists,{name:title,items:[]}]},()=>{setName('');setList(lists.length);pick(true);ask(false);});
  }
  const rows=items.map(item=>{
    const p=byId.get(item.id);
    const changed=p&&p.size!==item.size;
    const available=p&&!changed?Math.max(0,Math.min(p.stock,99)-p.cart):0;
    const line=available>=item.qty?{...keyOf(p),qty:item.qty,cart:p.cart}:null;
    return {item,p,changed,line};
  });
  const lines=rows.map(r=>r.line).filter(Boolean);
  const total=lines.reduce((sum,p)=>sum+p.price*p.qty,0);
  const add=selected=>request('post',{items:selected});
  const options=[...packs].sort((a,b)=>Number(b.id===Number(pack))-Number(a.id===Number(pack)));
  return <Box>
    <Box row>{button('‹ '+t.back,back)}{button(t.cart,openCart)}</Box>
    <Label heading>{t.title}</Label>
    <Box row>{['orders','frequent','favorites','lists'].map(k=><Button key={k} title={t[k]} active={section===k} disabled={busy} action={()=>{select(k);ask(false);pick(false);say('');}}/>)}</Box>
    {section==='orders'&&orders.length>0&&<Box row>{orders.map(o=><Button key={o.id} title={t.order+' '+o.number} active={current?.id===o.id} disabled={busy} action={()=>{setOrder(o.id);say('');}}/>)}</Box>}
    {section==='lists'&&<Box>
      {lists.length<20&&<Box row><Field value={name} change={setName} placeholder={t.placeholder}/>{button('+ '+t.create,create,false,!name.trim())}</Box>}
      <Box row>{lists.map((l,i)=><Button key={l.name} title={l.name+' ('+l.items.length+')'} active={index===i} disabled={busy} action={()=>{setList(i);ask(false);pick(false);say('');}}/>)}</Box>
      {lists.length>0&&<Box row>{button(confirm?t.confirm:t.delete,()=>confirm?save({lists:lists.filter((_,i)=>i!==index)},()=>{ask(false);setList(0);pick(false);}):ask(true))}
      {confirm&&button(t.cancel,()=>ask(false))}</Box>}
    </Box>}
    {saved&&(section==='favorites'||lists.length>0)&&<Box row>{button(picker?t.done:'+ '+t.add,()=>pick(!picker),true)}</Box>}
    {status}
    {picker&&saved&&<Box>
      {options.map(p=>{
        const has=items.some(x=>x.id===p.id);
        return <Box card key={p.id}><Label strong>{display(p)}</Label><Box row><Label>{p.size} · {money(p.price)}</Label>
        {button(has?'✓ '+t.saved:'+ '+t.save,()=>replace([...items,keyOf(p)]),false,has||items.length>=100,t.save+' '+display(p)+' '+p.size)}</Box></Box>;
      })}
    </Box>}
    {!picker&&items.length===0&&<Label>{saved?t.empty:t.history}</Label>}
    {!picker&&items.length>0&&<Box>
      <Label>{t.stock}</Label>
      {lines.length<items.length&&<Label warn>{t.skip}</Label>}
      {lines.length>0&&button(t.all+' ('+lines.length+') · '+money(total),()=>add(lines),true,failed)}
      {rows.map(({item,p,changed,line})=>{
        const title=p?display(p):item.name;
        const adjust=qty=>replace(items.map(x=>x.id===item.id?{...x,qty}:x));
        return <Box card key={item.id}>
          <Label strong>{title} · {item.size}</Label>
          {p&&<Label>{item.qty} × {money(p.price)} · {t.left}: {p.stock} · {t.basket}: {p.cart}</Label>}
          {item.count>0&&<Label>{item.count} {t.counts}</Label>}
          {p&&item.price!==p.price&&<Label warn>{t.previous} {money(item.price)} → {money(p.price)}</Label>}
          {!line&&<Label warn>{changed?t.changed:t.unavailable}</Label>}
          <Box row>
            {section==='lists'&&button('−',()=>adjust(item.qty-1),false,item.qty<=1,t.less+' '+title)}
            {section==='lists'&&<Label strong>{item.qty}</Label>}
            {section==='lists'&&button('+',()=>adjust(item.qty+1),false,item.qty>=99,t.more+' '+title)}
            {saved&&button(t.remove,()=>replace(items.filter(x=>x.id!==item.id)),false,false,t.remove+' '+title)}
            {line&&button(t.one,()=>add([line]),false,failed,t.one+' '+title)}
          </Box>
        </Box>;
      })}
    </Box>}
  </Box>;
}

function useShoppingRequest(setData,setBusy,say,onAdded){
  const lock=useRef(false);
  const request=useCallback(async (method,body,after)=>{
    if(lock.current)return;
    lock.current=true;setBusy(true);say('');
    try {
      const response=await api[method](method==='post'?'/shopping/cart':'/shopping',body);
      setData(response.data);
      if(method==='post'){say('added');onAdded?.();}
      if(method==='put')say('saved');
      after?.();
    } catch(e){say(e.response?.status===409?'stale':'error');}
    finally{lock.current=false;setBusy(false);}
  },[onAdded,setData,setBusy,say]);
  useEffect(()=>{void Promise.resolve().then(()=>request('get'));},[request]);
  return request;
}
