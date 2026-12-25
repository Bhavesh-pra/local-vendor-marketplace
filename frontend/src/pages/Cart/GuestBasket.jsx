import { PickupSelect } from '../../components/Pickup.jsx';
import api from '../../lib/axios.js';
import '../../components/Product/VariantSelector.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { readBasket, saveBasket } from '../../lib/guestBasket.js';
import { createCart, addCartItem } from '../../services/cartService.js';
import { useLanguage } from '../../context/useLanguage.js';
import { ROUTES, productPath } from '../../constants/routes.js';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';

export function GuestBasket({ signedIn }) {
  const [rows, setRows] = useState(readBasket);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [options,setOptions] = useState({delivery_enabled:false,areas:[],runs:[]});
  const [pickup,setPickup]=useState(null);
  const [method,setMethod] = useState('pickup');
  const [areaId,setAreaId] = useState('');
  const [runKey,setRunKey] = useState('');
  const [quote,setQuote] = useState(null);
  useEffect(()=>{api.get('/delivery/options').then(({data})=>setOptions(data)).catch(()=>{});},[]);
  useEffect(()=>{
    if(signedIn||!rows.length){setQuote(null);return;}
    const area=options.areas?.find(x=>String(x.delivery_area_id)===String(areaId));
    const run=options.runs?.find(x=>String(x.delivery_run_id)+'|'+x.date===runKey);
    if(method==='delivery'&&(!area||!run)){setQuote(null);return;}
    let active=true;
    setQuote(null);
    api.post('/guest/quote',{items:rows.map(({variant_id,quantity,price})=>({variant_id,quantity,price})),
      fulfillment_method:method,delivery_area_id:area?.delivery_area_id,delivery_pincode:area?.pincode,
      delivery_run_id:run?.delivery_run_id,delivery_run_date:run?.date})
      .then(({data})=>{if(active){setQuote(data);setError('');}})
      .catch(err=>{if(active){setQuote(null);setError(err.response?.data?.message||'Could not calculate the total.');}});
    return ()=>{active=false;};
  },[rows,signedIn,method,areaId,runKey,options]);
  const { language, t } = useLanguage();
  const label = (en, mr, hi) => ({en,mr,hi})[language] || en;
  const update = next => { saveBasket(next); setRows(next); };
  const change = (id, delta) => {
    try { update(rows.map(r => r.variant_id === id ? {...r, quantity: r.quantity + delta} : r).filter(r => r.quantity > 0)); }
    catch { setError('Unable to save your changes.'); }
  };
  const [receipt, setReceipt] = useState('');
  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const items = rows.map(({variant_id,quantity,price})=>({variant_id,quantity,price}));
      const area=options.areas?.find(x=>String(x.delivery_area_id)===String(areaId));
      const run=options.runs?.find(x=>String(x.delivery_run_id)+'|'+x.date===runKey);
      const field = 'guest-order-key:' + JSON.stringify({items,method,areaId,runKey,pickupTime:pickup?.pickup_time,pickupDate:pickup?.pickup_date});
      const key = sessionStorage.getItem(field) || (await api.get('/guest/pickup/key')).data.key;
      sessionStorage.setItem(field,key);
      const result = await api.post('/guest/pickup',{
        pickup_date:pickup?.pickup_date,pickup_time:pickup?.pickup_time,key,items,name:data.get('name'),phone:data.get('phone'),paymentMethod:'COD',fulfillment_method:method,
        delivery_area_id:area?.delivery_area_id,delivery_pincode:area?.pincode,
        delivery_run_id:run?.delivery_run_id,delivery_run_date:run?.date,
        delivery_landmark:data.get('landmark'),
      },{timeout:30000});
      setReceipt(result.data.order_number);
      update([]);
      sessionStorage.removeItem(field);
    } catch (err) {
      if(err.response?.data?.code==='PICKUP_CONFLICT'){
        setPickup(null);
        api.get('/delivery/options').then(({data})=>setOptions(data)).catch(()=>{});
      }
      setError(err.response?.data?.message || label('Retry checkout','पुन्हा प्रयत्न करा','दोबारा कोशिश करें')); }
    finally { setBusy(false); }
  };
  const merge = async () => {
    setBusy(true);
    try {
      const { cart_id } = await createCart();
      for (const {product_id, variant_id, quantity} of rows) {
        await addCartItem({cart_id, product_id, variant_id, quantity});
        update(readBasket().filter(r => r.variant_id !== variant_id));
      }
      window.location.reload();
    } catch { setError(label('Check your cart before retrying.', 'पुन्हा प्रयत्न करण्यापूर्वी कार्ट तपासा.', 'फिर प्रयास करने से पहले कार्ट जाँचें।')); }
    finally { setBusy(false); }
  };
  return <PageLayout><section className="container" style={{maxWidth:680,paddingBlock:36}}>
    <h1>{label('Guest basket','पाहुण्यांची टोपली','गेस्ट कार्ट')}</h1>
    {receipt && <h2 role="status">{label('Order confirmed','ऑर्डर स्वीकारली','ऑर्डर स्वीकार हुआ')} · {receipt} {method==='pickup' && pickup && ` · ${pickup.pickup_date} ${pickup.pickup_time} IST`}</h2>}
    {rows.map(r => <div key={r.variant_id} style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center',paddingBlock:18,borderBottom:'1px solid #d6d6d6'}}>
      <Link style={{flex:'1 1 180px'}} to={productPath(r.product_id)}>{r[language] || r.name} · {String(r.pack || '')}</Link>
      <button className="qty-step-btn" disabled={busy} aria-label={'− '+r.name} onClick={()=>change(r.variant_id,-1)}>−</button>
      <span>{r.quantity}</span>
      <button className="qty-step-btn" disabled={busy || r.quantity >= r.limit} aria-label={'+ '+r.name} onClick={()=>change(r.variant_id,1)}>+</button>
      <strong>₹{(r.price*r.quantity).toFixed(2)}</strong>
    </div>)}
    {!receipt && <p style={{marginBlock:20}}>{label('Estimated total','अंदाजे एकूण','अनुमानित कुल')} · ₹{rows.reduce((n,r)=>n+r.quantity*r.price,0).toFixed(2)}</p>}
    {!signedIn && !!rows.length && <form onSubmit={submit} style={{display:'grid',gap:12,maxWidth:440,marginBottom:24}}>
      <Link className="variant-pill active" to={ROUTES.LOGIN} state={{from:{pathname:ROUTES.CART}}}>{label('Sign in to use a coupon','कूपनसाठी प्रवेश करा','कूपन के लिए साइन इन करें')}</Link>
      <h2>{label('Guest checkout · Pay cash','खाते न उघडता ऑर्डर करा · रोख पैसे द्या','बिना खाते के ऑर्डर करें · नकद भुगतान करें')}</h2>
      <label>{label('Fulfilment','डिलिव्हरी पर्याय','डिलीवरी विकल्प')}<select value={method} onChange={e=>setMethod(e.target.value)} style={{display:'block',width:'100%',padding:12}}><option value="pickup">{label('Store pickup','दुकानातून घ्या','दुकान से लें')}</option>{options.delivery_enabled&&<option value="delivery">{label('Home delivery','घरपोच','घर पर डिलीवरी')}</option>}</select></label>
      {method==='pickup'&&<PickupSelect slots={options.pickups} value={pickup} onChange={setPickup} disabled={busy}/>}
      {method==='delivery'&&<>
        <label>{label('Village','गाव','गाँव')}<select required value={areaId} onChange={e=>setAreaId(e.target.value)} style={{display:'block',width:'100%',padding:12}}><option value="">Choose village</option>{options.areas?.map(area=><option key={area.delivery_area_id} value={area.delivery_area_id}>{area.village_name} · {area.pincode}{Number(area.minimum)>0?' · '+label('Minimum','किमान','न्यूनतम')+' ₹'+area.minimum:''}{area.fixed_fee!=null&&` · ₹${Number(area.fixed_fee)}`}{area.free_above!=null&&` · ${t('freeDeliveryFrom')} ₹${Number(area.free_above)}`}</option>)}</select></label>
        <label>{label('Delivery slot','डिलिव्हरी वेळ','डिलीवरी समय')}<select required value={runKey} onChange={e=>setRunKey(e.target.value)} style={{display:'block',width:'100%',padding:12}}><option value="">Choose slot</option>{options.runs?.filter(run=>run.available).map(run=><option key={run.delivery_run_id+'|'+run.date} value={run.delivery_run_id+'|'+run.date}>{run.date} · {run.time}</option>)}</select></label>
        <label>{label('Landmark','ओळखण्याची खूण','पहचान की जगह')}<input name="landmark" maxLength={200} style={{display:'block',width:'100%',padding:12}}/></label>
      </>}
      <label>{label('Name','नाव','नाम')}<input required name="name" autoComplete="name" maxLength={80} style={{display:'block',width:'100%',padding:12}}/></label>
      <label>{label('Mobile number','मोबाईल क्रमांक','मोबाइल नंबर')}<input required name="phone" autoComplete="tel-national" type="tel" pattern="[6-9][0-9]{9}" maxLength={10} style={{display:'block',width:'100%',padding:12}}/></label>
      {quote&&<p role="status">{label('Items','वस्तू','सामान')} ₹{quote.subtotal.toFixed(2)} + {label('Delivery','डिलिव्हरी','डिलीवरी')} ₹{quote.shipping_fee.toFixed(2)} = <strong>₹{quote.total.toFixed(2)}</strong></p>}
      <button disabled={busy||!quote||(method==='pickup'&&!pickup)} className="variant-pill active">{label('Confirm order','ऑर्डर निश्चित करा','ऑर्डर पक्की करें')}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    <div style={{display:'flex',alignItems:'center',gap:20,flexWrap:'wrap'}}>
      <Link to={ROUTES.HOME}>{label('Shop more','आणखी खरेदी करा','और खरीदें')}</Link>
      {rows.length > 0 && (signedIn ?
        <button className="variant-pill active" disabled={busy} onClick={merge}>{label('Add to my account cart','माझ्या कार्टमध्ये जोडा','मेरे कार्ट में जोड़ें')}</button> :
        <Link className="variant-pill active" to={ROUTES.LOGIN} state={{from:{pathname:ROUTES.CART}}}>{label('Already registered? Sign in (optional)','खाते आहे? प्रवेश करा (ऐच्छिक)','खाता है? लॉग इन करें (वैकल्पिक)')}</Link>)}
      {signedIn && <button disabled={busy} onClick={()=>{update([]);window.location.reload();}}>{t('cartTitle')} · {label('Discard guest items','पाहुण्यांच्या वस्तू काढा','गेस्ट सामान हटाएँ')}</button>}
    </div>
  </section></PageLayout>;
}
