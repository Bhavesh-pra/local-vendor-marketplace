import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '../LanguageContext';
import { api } from '../api';
import { resolveMediaUrl } from '../mediaUrl.mjs';
import { colors } from '../theme';

export function StoreHighlights({ products }) {
  const {text,language} = useLanguage();
  const router = useRouter();
  const [options,setOptions]=useState(null);
  const [offers,setOffers] = useState([]);
  useEffect(()=>{
    api.get('/delivery/options').then(({data})=>setOptions(data)).catch(()=>{});
    api.get('/store/offers').then(({data})=>{if(Array.isArray(data))setOffers(data);}).catch(()=>{});
  },[]);
  const stock = products.filter(p=>Number(p.total_stock)>0 && !p.sku?.startsWith('DEMO-GROCERY-'));
  const savings = p=>Number(p.mrp || p.compare_at_price || 0)-Number(p.selling_price);
  const deals = stock.filter(p=>savings(p)>0).sort((a,b)=>savings(b)-savings(a));
  const picks = (deals.length ? deals : stock.filter(p=>Number(p.selling_price)<50)).slice(0,4);
  const seen = new Set();
  const more = stock.filter(p=>!picks.includes(p)).sort((a,b)=>b.average_rating-a.average_rating)
    .filter(p=>!seen.has(p.category_id) && seen.add(p.category_id)).slice(0,6);

  function shelf(items,title,feature) {
    if (!items.length) return null;
    return <View style={{backgroundColor:feature?colors.forest:colors.mint,padding:14,borderRadius:16,gap:10}}>
      <Text style={{fontSize:19,fontWeight:'700',color:feature?'white':colors.forest}}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10}}>
        {items.map(p=><Pressable key={p.product_id} accessibilityRole="button"
          style={{width:124,padding:10,backgroundColor:'white',gap:6,borderRadius:10}}
          onPress={()=>router.push({pathname:'/product',params:{id:p.product_id}})}>
          {p.image_url && <Image source={{uri:resolveMediaUrl(p.image_url,process.env.EXPO_PUBLIC_API_URL)}} style={{height:72,width:'100%'}} resizeMode="contain"/>}
          <Text numberOfLines={2} style={{color:colors.ink}}>{language==='mr' && p.product_name_mr || language==='hi' && p.product_name_hi || p.product_name}</Text>
          <Text style={{fontWeight:'700',color:colors.forest}}>{p.size_or_quantity || [p.pack_size,p.pack_unit].filter(Boolean).join(" ")} · ₹{Number(p.selling_price)} {savings(p)>0 && <Text style={{textDecorationLine:'line-through'}}>₹{Number(p.mrp||p.compare_at_price)}</Text>}</Text>
        </Pressable>)}
      </ScrollView>
    </View>;
  }
  const next = options?.pickups?.find(slot=>slot.remaining>0);
  return <>
    {options && <View style={{backgroundColor:colors.mint,borderRadius:12,padding:12,gap:4}}>
      <Text style={{color:colors.forest,fontWeight:'700'}}>{options.delivery_enabled && options.areas?.length
        ? text('वितरण क्षेत्र','Delivery areas','डिलीवरी क्षेत्र')+' · '+options.areas.map(a=>a.village_name || a.pincode).join(', ')
        : text('सध्या फक्त दुकानातून पिकअप','Store pickup only for now','अभी केवल दुकान से पिकअप')}</Text>
      {next && <Text>{text('पुढील पिकअप','Next pickup','अगला पिकअप')} · {next.pickup_date} · {next.pickup_time} IST</Text>}
    </View>}
    {shelf(picks,deals.length?text('आजच्या सवलती','Today’s deals','आज के ऑफ़र'):text('₹५० पेक्षा कमी','Finds under ₹50','₹50 से कम'),true)}
    <Pressable accessibilityRole="button" onPress={()=>router.push('/(tabs)/cart')} style={{backgroundColor:colors.amberBg,borderRadius:10,padding:14,gap:6}}>
      <Text style={{fontWeight:'700',color:colors.due}}>{text('प्रवेश केल्यावर टोपलीत कूपन वापरा','Use coupons in your signed-in basket','साइन इन करके कार्ट में कूपन लगाएँ')}</Text>
      {offers.map(c=><Text key={c.coupon_code}>{c.coupon_code} · {c.coupon_type==='free_shipping'?text('मोफत वितरण','Free delivery','मुफ़्त डिलीवरी'):c.coupon_type==='percentage'?Number(c.discount_value)+'%':'₹'+Number(c.discount_value)} {c.coupon_type==='percentage' && c.max_discount_amount!=null ? text('कमाल','up to','अधिकतम')+' ₹'+Number(c.max_discount_amount) : ''} {Number(c.min_order_value)>0?'· ₹'+Number(c.min_order_value)+'+':''}</Text>)}
    </Pressable>
    {shelf(more,text('तुम्हाला आवडू शकते','You might like','आपको पसंद आ सकते हैं'),false)}
  </>;
}
