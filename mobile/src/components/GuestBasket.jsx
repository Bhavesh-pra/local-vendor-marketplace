import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, getError } from '../api';
import { basket, clearBasket, updateBasket } from '../basket';
import { PickupChoices } from './Pickup';
import { useLanguage } from '../LanguageContext';
import { ActionButton, Field, common, PageTitle, RetryState } from './UI';

export function GuestBasket({ signedIn, onFinish }) {
  const {text,language} = useLanguage();
  const router = useRouter();
  const [rows,setRows] = useState([]);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(true);
  const [options,setOptions] = useState({delivery_enabled:false,areas:[],runs:[]});
  const [method,setMethod] = useState('pickup');
  const [areaId,setAreaId] = useState(null);
  const [runKey,setRunKey] = useState(null);
  const [landmark,setLandmark] = useState('');
  const [quote,setQuote] = useState(null);
  useEffect(()=>{api.get('/delivery/options').then(({data})=>setOptions(data)).catch(()=>{});},[]);
  useEffect(()=>{
    if(signedIn||!rows.length){setQuote(null);return;}
    const area=options.areas.find(x=>x.delivery_area_id===areaId);
    const run=options.runs.find(x=>x.delivery_run_id+'|'+x.date===runKey);
    if(method==='delivery'&&(!area||!run)){setQuote(null);return;}
    let active=true;
    setQuote(null);
    api.post('/guest/quote',{items:rows.map(({variant_id,quantity,price})=>({variant_id,quantity,price})),
      fulfillment_method:method,delivery_area_id:area?.delivery_area_id,delivery_pincode:area?.pincode,
      delivery_run_id:run?.delivery_run_id,delivery_run_date:run?.date})
      .then(({data})=>{if(active)setQuote(data)}).catch(()=>{if(active)setQuote(null)});
    return ()=>{active=false};
  },[signedIn,rows,method,areaId,runKey,options]);
  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const result = [];
      for (const row of await basket()) {
        const {data} = await api.get('/products/'+row.product_id, {validateStatus:n=>n===200 || n===404});
        const pack = data.variants?.find(v=>v.variant_id===row.variant_id && v.status==='active');
        result.push({...row,hi:data.product_name_hi,mr:data.product_name_mr,name:data.product_name || '#'+row.product_id,pack:pack?.size || pack?.sku,
          limit:Math.min(99,Number(pack?.available_stock || 0)),price:Number(pack?.selling_price || 0)});
      }
      setRows(result);
      if (!result.length && signedIn) onFinish();
    } catch(err) { setError(getError(err)); }
    finally { setBusy(false); }
  },[signedIn,onFinish]);
  useFocusEffect(useCallback(()=>{load();},[load]));
  async function change(row,next) {
    setBusy(true);
    try {
      setKey('');
      await updateBasket(row.product_id,row.variant_id,next,row.limit);
      await load();
    } catch(err) { setError(getError(err,err.message)); setBusy(false); }
  }
  const [name,setName] = useState('');
  const [phone,setPhone] = useState('');
  const [receipt,setReceipt] = useState('');
  const [pickup,setPickup]=useState(null);
  const [key,setKey] = useState('');
  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      const checkoutKey = key || (await api.get('/guest/pickup/key')).data.key;
      setKey(checkoutKey);
      const items = rows.map(({variant_id,quantity,price})=>({variant_id,quantity,price}));
      const area=options.areas.find(x=>x.delivery_area_id===areaId);
      const run=options.runs.find(x=>x.delivery_run_id+'|'+x.date===runKey);
      const {data} = await api.post('/guest/pickup',{key:checkoutKey,items,name,phone,pickup_time:pickup?.pickup_time,pickup_date:pickup?.pickup_date,paymentMethod:'COD',
        fulfillment_method:method,delivery_area_id:area?.delivery_area_id,delivery_pincode:area?.pincode,
        delivery_run_id:run?.delivery_run_id,delivery_run_date:run?.date,delivery_landmark:landmark},{timeout:30000});
      setReceipt(data.order_number);
      await clearBasket();
      setRows([]);
      setKey('');
    } catch(err) {
      setError(getError(err));
      if(err.response?.data?.code==='PICKUP_CONFLICT'){
        setPickup(null);
        api.get('/delivery/options').then(({data})=>setOptions(data)).catch(()=>{});
      }
    }
    finally { setBusy(false); }
  }
  async function transfer() {
    setBusy(true);
    try {
      const {data} = await api.post('/carts/');
      for(const {product_id,variant_id,quantity} of rows) {
        await api.post('/cart-items/',{product_id,variant_id,quantity,cart_id:data.cart_id});
        await updateBasket(product_id,variant_id,0,0);
      }
      onFinish();
    } catch(err) { setError(getError(err)); setBusy(false); }
  }
  return <SafeAreaView style={common.screen}><ScrollView contentContainerStyle={common.content}>
    <PageTitle title={text('पाहुण्यांची टोपली','Guest basket')}/>
    {error ? <RetryState message={error} onRetry={load}/> : <>
      {rows.map(row=><View style={common.card} key={row.variant_id}>
        <Text style={common.sectionTitle}>{row[language] || row.name} · {row.pack}</Text>
        <Text style={common.body}>{row.quantity>row.limit ? text('साठा तपासा','Check stock') : '₹'+(row.quantity*row.price).toFixed(2)}</Text>
        <View style={{flexDirection:'row',alignItems:'center',gap:16}}>
          <ActionButton secondary title={row.quantity===1 || row.quantity>row.limit?text('काढा','Remove'):'−'} disabled={busy} onPress={()=>change(row,row.quantity>row.limit?0:row.quantity-1)}/>
          <Text>{row.quantity}</Text>
          <ActionButton secondary title="+" disabled={busy || row.quantity>=row.limit} onPress={()=>change(row,row.quantity+1)}/>
        </View>
      </View>)}
      <Text style={common.sectionTitle}>{text('अंदाजे एकूण','Estimated total')} · ₹{rows.reduce((sum,r)=>sum+r.price*r.quantity,0).toFixed(2)}</Text>
      {!!receipt && <Text style={common.sectionTitle}>{text('ऑर्डर स्वीकारली','Order confirmed')} · {receipt} {method==='pickup'&&pickup&&` · ${pickup.pickup_date} ${pickup.pickup_time} IST`}</Text>}
      {!signedIn && !!rows.length && <ActionButton secondary title={text('कूपनसाठी प्रवेश करा','Sign in to use a coupon','कूपन के लिए साइन इन करें')} onPress={()=>router.push('/login')}/>}
      {!signedIn && !!rows.length && rows.every(r=>r.quantity<=r.limit) && <>
        <Text style={common.sectionTitle}>{text('पाहुणे म्हणून ऑर्डर · रोख पैसे द्या','Guest checkout · Pay cash','गेस्ट ऑर्डर · नकद भुगतान')}</Text>
        <View style={{flexDirection:'row',gap:12}}><ActionButton secondary={method!=='pickup'} title={text('दुकानातून घ्या','Pickup')} onPress={()=>{setMethod('pickup');setKey('')}}/>
          {options.delivery_enabled&&<ActionButton secondary={method!=='delivery'} title={text('घरपोच','Delivery')} onPress={()=>{setMethod('delivery');setKey('')}}/>}</View>
        {method==='pickup'&&<PickupChoices slots={options.pickups} selected={pickup} onSelect={slot=>{setPickup(slot);setKey('');}}/>}
        {method==='delivery'&&<>
          <Text style={common.sectionTitle}>{text('गाव निवडा','Choose village')}</Text>
          {options.areas.map(area=><Pressable key={area.delivery_area_id} accessibilityRole="button" onPress={()=>{setAreaId(area.delivery_area_id);setKey('')}} style={common.card}><Text>{area.village_name} · {area.pincode}{area.fixed_fee!=null&&` · ₹${Number(area.fixed_fee)}`}{area.free_above!=null&&` · ${text('मोफत वितरण किमान','Free from')} ₹${Number(area.free_above)}`}{areaId===area.delivery_area_id?' ✓':''}</Text></Pressable>)}
          <Text style={common.sectionTitle}>{text('वेळ निवडा','Choose delivery slot')}</Text>
          {options.runs.filter(run=>run.available).map(run=><Pressable key={run.delivery_run_id+'|'+run.date} accessibilityRole="button" onPress={()=>{setRunKey(run.delivery_run_id+'|'+run.date);setKey('')}} style={common.card}><Text>{run.date} · {run.time}{runKey===run.delivery_run_id+'|'+run.date?' ✓':''}</Text></Pressable>)}
          <Field label={text('ओळखण्याची खूण','Landmark')} value={landmark} onChangeText={setLandmark}/>
        </>}
        <Field label={text('नाव','Name')} value={name} onChangeText={setName} maxLength={80}/>
        <Field label={text('मोबाईल क्रमांक','Mobile number')} value={phone} keyboardType="phone-pad" onChangeText={setPhone} maxLength={10}/>
        {quote&&<Text style={common.sectionTitle}>₹{quote.subtotal.toFixed(2)} + ₹{quote.shipping_fee.toFixed(2)} = ₹{quote.total.toFixed(2)}</Text>}
        <ActionButton title={text('ऑर्डर निश्चित करा','Confirm order')} disabled={(method==='pickup'&&!pickup)||!quote||!name.trim() || !/^[6-9]\d{9}$/.test(phone)} loading={busy} onPress={submit}/>
      </>}
      {!!rows.length && <ActionButton secondary={!signedIn} title={signedIn?text('माझ्या खात्यात जोडा','Add to my account basket'):text('प्रवेश करा (ऐच्छिक)','Sign in (optional)')} loading={busy} disabled={rows.some(r=>r.quantity>r.limit)} onPress={signedIn?transfer:()=>router.push('/login')}/>}
    </>}
    <ActionButton secondary title={text('खरेदी करा','Browse products')} onPress={()=>router.replace('/(tabs)')}/>
  </ScrollView></SafeAreaView>;
}
