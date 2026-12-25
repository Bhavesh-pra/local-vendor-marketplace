import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, getSession, getError } from '../src/api';
import { addPack } from '../src/basket';
import { useLanguage } from '../src/LanguageContext';
import { ActionButton, common, RetryState } from '../src/components/UI';
import { resolveMediaUrl } from '../src/mediaUrl.mjs';
import { colors } from '../src/theme';
import { CartButton } from '../src/components/CartButton';

export default function Product() {
  const { id, pack } = useLocalSearchParams();
  const router = useRouter();
  const { language, text } = useLanguage();
  const [state, setState] = useState({});
  const [attempt, retry] = useState(0);
  const [selected, select] = useState(null);
  useEffect(()=>{if(selected?.variant_id)getSession().then(u=>u&&api.post('/club/view',{id:selected.variant_id})).catch(()=>{})},[selected?.variant_id]);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setState({});
      try {
        if (!/^\d+$/.test(String(id))) throw new Error();
        const {data} = await api.get('/products/' + id, {signal:controller.signal});
        if (controller.signal.aborted) return;
        const variants = data.variants.filter(v => v.status === 'active');
        const available = variants.filter(v => Number(v.available_stock) > 0);
        select(available.find(v=>String(v.variant_id)===String(pack)) || available.find(v => Number(v.is_default) === 1) || available[0] || variants[0]);
        setQuantity(1);
        setState({product:data, variants});
      } catch (error) {
        if (!controller.signal.aborted) setState({error});
      }
    }
    load();
    return () => controller.abort();
  }, [id,pack,attempt]);
  const {product, variants, error} = state;
  const demo = product?.sku?.startsWith('DEMO-GROCERY-');
  const limit = Math.min(99, Number(selected?.available_stock || 0));
  const price = Number(selected?.selling_price ?? product?.selling_price ?? 0);
  const add = async () => {
    setBusy(true);
    try { await addPack(product, selected, quantity); router.push('/(tabs)/cart'); }
    catch (err) { Alert.alert(text('टोपलीत जोडता आले नाही','Could not add item'),getError(err,err.message)); }
    finally { setBusy(false); }
  };
  return <SafeAreaView style={common.screen}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:16}}>
      <Pressable accessibilityRole="button" onPress={()=>router.canGoBack()?router.back():router.replace('/(tabs)')} style={{paddingVertical:12}}>
        <Text style={{fontSize:17,color:colors.forest,fontWeight:'700'}}>←  {text('मागे','Back')}</Text>
      </Pressable>
      <CartButton />
    </View>
    <ScrollView contentContainerStyle={common.content}>
      {error ? <RetryState title={text('वस्तू सापडली नाही','Unable to load item')} message={getError(error)} onRetry={()=>retry(n=>n+1)}/> : !product ? <ActivityIndicator color={colors.forest}/> : <>
        <Image source={{uri:resolveMediaUrl(product.image_url,process.env.EXPO_PUBLIC_API_URL)}} resizeMode="contain" style={{height:235,backgroundColor:colors.surface,borderRadius:16,borderWidth:1,borderColor:colors.outline}}/>
        <Text style={{fontSize:26,fontWeight:'700',color:colors.ink}}>{language==='hi' && product.product_name_hi || language==='mr' && product.product_name_mr || product.product_name}</Text>
        <Text style={{fontSize:24,color:colors.forest,fontWeight:'700'}}>₹{price.toLocaleString('en-IN')}</Text>
        <Text style={common.sectionTitle}>{text('पॅक निवडा','Choose a pack')}</Text>
        <View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>
          {variants.map(v=><Pressable key={v.variant_id} accessibilityRole="button" accessibilityState={{selected:v===selected}} disabled={busy || v.available_stock<=0} onPress={()=>{select(v);setQuantity(1);}}
            style={{borderWidth:1,borderColor:v===selected?colors.forest:colors.outline,backgroundColor:v===selected?colors.mint:colors.surface,padding:14,borderRadius:10}}>
            <Text>{[v.size,v.weight,v.model,v.storage,v.color!=='Default'&&v.color].filter(Boolean).join(' · ') || v.sku || v.variant_id}</Text>
            <Text>{v.available_stock>0?'₹'+Number(v.selling_price):text('संपले','Sold out')}</Text>
          </Pressable>)}
        </View>
        <Text style={common.body}>{/illustrative/i.test(product.description) ? text('चाचणीसाठी किंमत व साठा दाखवला आहे.','Test listing. Price and stock are illustrative.','कीमत और स्टॉक परीक्षण के लिए हैं।') : product.description}</Text>
        {demo || !limit || product.product_status!=='active' ? <Text style={common.sectionTitle}>{demo?text('डेमो · विक्रीसाठी नाही','Demo · not for sale'):text('संपले','Out of stock')}</Text> : <>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
            <ActionButton title="−" secondary disabled={busy || quantity<=1} onPress={()=>setQuantity(quantity-1)}/>
            <Text style={common.sectionTitle}>{quantity} × ₹{price}</Text>
            <ActionButton title="+" secondary disabled={busy || quantity>=limit} onPress={()=>setQuantity(quantity+1)}/>
          </View>
          <ActionButton title={text('टोपलीत जोडा','Add to basket')+' · ₹'+(quantity*price).toFixed(2)} loading={busy} onPress={add}/>
        </>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}
