import { Offers } from '../../src/Deals';
import { useLanguage } from '../../src/LanguageContext';
import { PickupChoices } from '../../src/components/Pickup';
import { GuestBasket } from '../../src/components/GuestBasket';
import { basket } from '../../src/basket';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { api, getError, getSession } from '../../src/api';
import { ActionButton, common, Field, Notice, RetryState } from '../../src/components/UI';
import { colors, space } from '../../src/theme';
import { FigmaIcon } from '../../src/components/FigmaIcon';
import { resolveMediaUrl } from '../../src/mediaUrl.mjs';

const money=(n)=>`₹${Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2})}`;

function FlashyPurchaseButton({ onPress, disabled, busy }) {
  const {text}=useLanguage();
  const shimmer = useRef(new Animated.Value(0)).current;
  const nudge = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((val) => { if (active) setReduceMotion(val); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotion);
    return () => { active = false; sub?.remove?.(); };
  }, []);

  useEffect(() => {
    if (disabled || reduceMotion) {
      shimmer.stopAnimation();
      nudge.stopAnimation();
      return;
    }
    const shimmerLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.delay(1100),
      ]),
    );
    const nudgeLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(nudge, { toValue: 4, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(nudge, { toValue: 0, duration: 750, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    shimmerLoop.start();
    nudgeLoop.start();
    return () => {
      shimmerLoop.stop();
      nudgeLoop.stop();
    };
  }, [disabled, reduceMotion, shimmer, nudge]);

  const shimmerX = shimmer.interpolate({ inputRange: [0, 1], outputRange: [-140, 280] });

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.placeButton,
        pressed && !disabled && { transform: [{ scale: 0.97 }] },
        disabled && { opacity: 0.55 },
      ]}
    >
      {!disabled && !reduceMotion && (
        <Animated.View
          pointerEvents="none"
          style={[styles.placeButtonShimmer, { transform: [{ translateX: shimmerX }, { skewX: '-20deg' }] }]}
        />
      )}
      <Text style={styles.placeButtonText}>{busy ? text("थांबा…", "Please wait…") : text("ऑर्डर द्या", "Place order")}</Text>
      <Animated.View style={{ transform: [{ translateX: nudge }] }}>
        <Ionicons name="arrow-forward" size={18} color="#A3D977" />
      </Animated.View>
    </Pressable>
  );
}
export default function Cart(){
  const [mode,setMode]=useState('loading');
  const finish=useCallback(()=>setMode('account'),[]);
  useFocusEffect(useCallback(()=>{
    let live=true;
    Promise.all([getSession(),basket()]).then(([user,rows])=>{
      if(live)setMode(!user?'guest':rows.length?'transfer':'account');
    }).catch(()=>{if(live)setMode('guest');});
    return ()=>{live=false;};
  },[]));
  if(mode==='loading')return <View style={common.screen}/>;
  if(mode!=='account')return <GuestBasket signedIn={mode==='transfer'} onFinish={finish}/>;
  return <AccountCart/>;
}

function AccountCart(){
  const {text,language}=useLanguage();
  const router=useRouter();const insets=useSafeAreaInsets();const [items,setItems]=useState([]);const [savedItems,setSavedItems]=useState([]);const [cartId,setCartId]=useState(null);const [loading,setLoading]=useState(true);const [loadError,setLoadError]=useState('');const [busy,setBusy]=useState(false);const [user,setUser]=useState(null);const [paymentConfig,setPaymentConfig]=useState({enabled:false});
  const [pickups,setPickups]=useState([]);
  const [pickup,setPickup]=useState(null);
  const [fulfillment,setFulfillment]=useState('pickup');const [pay,setPay]=useState('COD');const [areas,setAreas]=useState([]);const [runs,setRuns]=useState([]);const [deliveryEnabled,setDeliveryEnabled]=useState(false);const [areaId,setAreaId]=useState(null);const [run,setRun]=useState(null);const [account,setAccount]=useState(null);const [summary,setSummary]=useState(null);
  const [couponDraft,setCouponDraft]=useState('');const [couponApplied,setCouponApplied]=useState('');const [couponMessage,setCouponMessage]=useState('');
  const [form,setForm]=useState({name:'',phone:'',village:'',landmark:''});const set=(key,value)=>setForm(old=>({...old,[key]:value}));
  const load=useCallback(async()=>{
    setLoading(true);
    setLoadError('');
    try{
      const [carts,options,me,userData,saved,payments,profile]=await Promise.all([
        api.get('/carts/'),api.get('/delivery/options'),api.get('/udhari/me'),getSession(),
        api.get('/cart-items/saved').catch(()=>({data:[]})),api.get('/api/payments/config').catch(()=>({data:{enabled:false}})),
        api.get('/me/profile').catch(()=>({data:{}}))
      ]);
      const active=Array.isArray(carts.data)?carts.data.find(item=>item.status==='active'):null;
      const nextItems=active?(await api.get('/cart-items',{params:{cart_id:active.cart_id}})).data:[];
      const nextAreas=options.data.areas||[];
      const nextRuns=(options.data.runs||[]).filter(slot=>slot.available);
      setCartId(active?.cart_id||null);setItems(Array.isArray(nextItems)?nextItems:[]);setSavedItems(Array.isArray(saved.data)?saved.data:[]);setPaymentConfig(payments.data||{enabled:false});
      setPickups(options.data.pickups||[]);
      setPickup(old=>(options.data.pickups||[]).find(s=>s.pickup_date===old?.pickup_date&&s.pickup_time===old?.pickup_time)||null);
      setAreas(nextAreas);setRuns(nextRuns);setDeliveryEnabled(Boolean(options.data.delivery_enabled));
      setAreaId(previous=>nextAreas.some(area=>String(area.delivery_area_id)===String(previous))?previous:nextAreas[0]?.delivery_area_id||null);
      setRun(previous=>nextRuns.some(slot=>String(slot.delivery_run_id)===String(previous?.delivery_run_id)&&slot.date===previous?.date)?previous:nextRuns[0]||null);
      if(!nextItems?.length){setCouponApplied('');setCouponDraft('');setCouponMessage('');}
      setAccount(me.data);setUser(userData);setForm(old=>({...old,name:old.name||userData?.username||'',phone:old.phone||profile.data?.phone||'',village:old.village||profile.data?.city||nextAreas[0]?.village_name||'',landmark:old.landmark||profile.data?.address_line_1||''}));
    }catch(error){setLoadError(getError(error,text("टोपलीची माहिती लोड झाली नाही.", "Could not load your cart.")));}
    finally{setLoading(false);}
  },[text]);
  useFocusEffect(useCallback(()=>{load();},[load]));
  useEffect(()=>{if(fulfillment==='delivery'&&!areaId&&areas[0])setAreaId(areas[0].delivery_area_id);},[fulfillment,areas,areaId]);
  useEffect(()=>{if(!run&&runs[0])setRun(runs[0]);},[runs,run]);
  const subtotal=useMemo(()=>items.reduce((n,item)=>n+Number(item.unit_price)*Number(item.quantity),0),[items]);
  const updateQty=async(item,qty)=>{try{if(qty<=0)await api.delete(`/cart-items/${item.cart_item_id}`);else await api.put(`/cart-items/${item.cart_item_id}`,{quantity:qty});await load();}catch(error){Alert.alert(text("वस्तू बदलता आली नाही", "Could not update item"),getError(error));}};
  const applyCoupon=async()=>{const code=couponDraft.trim().toUpperCase();if(!code)return Alert.alert(text("कूपन कोड लिहा", "Enter a coupon"),text("दुकानाने दिलेला वैध कूपन कोड लिहा.", "Enter a valid store coupon."));if(!cartId)return;setBusy(true);try{const {data}=await api.post('/coupons/validate',{coupon_code:code,cart_id:cartId});if(!data.valid){setCouponApplied('');setCouponMessage(data.message||text("हा कूपन सध्या लागू होत नाही.", "This coupon does not apply."));return;}setCouponApplied(code);setCouponMessage(data.message||text("कूपन लागू झाले.", "Coupon applied."));}catch(error){setCouponApplied('');setCouponMessage(getError(error,text("कूपन तपासता आले नाही.", "Could not check coupon.")));}finally{setBusy(false);}};
  const saveForLater=async item=>{try{await api.post('/cart-items/saved',{product_id:item.product_id,variant_id:item.variant_id,cart_item_id:item.cart_item_id});await load();}catch(error){Alert.alert(text("वस्तू जतन करता आली नाही", "Could not save item"),getError(error));}};
  const moveSavedToCart=async item=>{try{await api.post(`/cart-items/saved/${item.id}/move`);await load();}catch(error){Alert.alert(text("वस्तू टोपलीत आणता आली नाही", "Could not move item to cart"),getError(error));}};
  const removeSaved=async item=>{try{await api.delete(`/cart-items/saved/${item.id}`);await load();}catch(error){Alert.alert(text("वस्तू काढता आली नाही", "Could not remove item"),getError(error));}};
  useEffect(()=>{let active=true;setSummary(null);if(!items.length)return;const selectedArea=areas.find(a=>String(a.delivery_area_id)===String(areaId));api.post('/cart/summary',{coupon_code:couponApplied||undefined,fulfillment_method:fulfillment,delivery_area_id:fulfillment==='delivery'?areaId:undefined,pincode:fulfillment==='delivery'?selectedArea?.pincode:undefined,delivery_run_id:fulfillment==='delivery'?run?.delivery_run_id:undefined,delivery_run_date:fulfillment==='delivery'?run?.date:undefined}).then(({data})=>{if(active)setSummary(data);}).catch(()=>{if(active)setSummary(null);});return ()=>{active=false;};},[items,fulfillment,areaId,run,areas,couponApplied]);
  const order=async()=>{
    if(!items.length){Alert.alert(text("टोपली रिकामी आहे", "Your cart is empty"),text("आधी काही वस्तू जोडा.", "Add some items first."));return;}
    if(fulfillment==='pickup'&&!pickup){Alert.alert(text('पिकअप वेळ निवडा','Choose a pickup time'));return;}
    if(!summary?.pricing_ready){Alert.alert(text("एकूण किंमत उपलब्ध नाही", "Total unavailable"),text("कृपया डिलिव्हरी पर्याय तपासा आणि पुन्हा प्रयत्न करा.", "Check delivery options and retry."));return;}
    if(form.phone.replace(/\D/g,'').length!==10){Alert.alert(text("फोन क्रमांक तपासा", "Check phone number"),text("१० अंकी फोन क्रमांक लिहा.", "Enter a 10-digit phone number."));return;}
    if(fulfillment==='delivery'&&(!deliveryEnabled||!areaId||!run)){Alert.alert(text("डिलिव्हरी उपलब्ध नाही", "Delivery unavailable"),text("डिलिव्हरी क्षेत्र आणि वेळ निवडा.", "Select an area and delivery time."));return;}
    if(pay==='UDHARI'&&!account?.enabled){Alert.alert(text("उधारी खाते सक्रिय नाही", "Credit is inactive"),text("उधारीसाठी आधी विनंती पाठवा आणि दुकान मालकाची मंजुरी मिळवा.", "Request credit and wait for store approval."));return;}
    setBusy(true);
    try{
      const carts=(await api.get('/carts/')).data;const active=carts.find(c=>c.status==='active');if(!active)throw new Error(text("टोपली रिकामी आहे.", "Your cart is empty."));
      const selectedArea=areas.find(a=>String(a.delivery_area_id)===String(areaId));
      const payload={...(fulfillment==='pickup'?{pickup_time:pickup.pickup_time,pickup_date:pickup.pickup_date}:{}),cart_id:active.cart_id,name:form.name||user?.username||'Customer',email:user?.email,phone:form.phone,fulfillment_method:fulfillment,paymentMethod:pay==='UDHARI'?'UDHARI':pay,coupon_code:couponApplied||undefined,delivery_area_id:fulfillment==='delivery'?areaId:undefined,delivery_village:fulfillment==='delivery'?(selectedArea?.village_name||form.village):undefined,delivery_pincode:fulfillment==='delivery'?selectedArea?.pincode:undefined,delivery_landmark:fulfillment==='delivery'?form.landmark:undefined,delivery_run_id:fulfillment==='delivery'?run.delivery_run_id:undefined,delivery_run_date:fulfillment==='delivery'?run.date:undefined,address:fulfillment==='delivery'?[form.village,form.landmark].filter(Boolean).join(', '):undefined};
      const {data:created}=await api.post('/orders',payload);
      if(pay==='UPI'){
        try{
          const {data:payment}=await api.post('/api/payments/initiate',{order_id:created.order_id,payment_method:'UPI'});
          const RazorpayCheckout=require('react-native-razorpay').default;
          const result=await RazorpayCheckout.open({key:payment.key_id,amount:payment.amount_paise,currency:payment.currency,order_id:payment.provider_order_id,name:'HariOm Kirana',description:`Order ${created.order_number}`,prefill:{email:user?.email,contact:form.phone,name:form.name}});
          await api.post('/api/payments/verify/razorpay',{razorpay_order_id:result.razorpay_order_id,razorpay_payment_id:result.razorpay_payment_id,razorpay_signature:result.razorpay_signature});
        }catch(paymentError){Alert.alert(text("ऑर्डर तयार आहे", "Order created"),text(`ऑर्डर ${created.order_number} तयार झाली. पेमेंट पूर्ण झाले नाही; ऑर्डरमध्ये जाऊन दुकानाशी संपर्क करा. ${getError(paymentError,'')}`,`Order ${created.order_number} was placed. Payment is incomplete. Contact the store from Orders. ${getError(paymentError,"")}`,`ऑर्डर ${created.order_number} बन गया। भुगतान अधूरा है। दुकान से संपर्क करें।`));router.replace('/(tabs)/orders');return;}
      }
      Speech.speak(text("तुमची ऑर्डर मिळाली आहे", "We received your order"),{language:language+'-IN',rate:0.9});
      Alert.alert(text("तुमची ऑर्डर मिळाली आहे", "We received your order"),text(`ऑर्डर ${created.order_number}`,`Order ${created.order_number}`,`ऑर्डर ${created.order_number}`),[{text:text("ठीक आहे", "OK"),onPress:()=>router.replace('/(tabs)/orders')}]);
    }catch(error){if(error.response?.data?.code==='PICKUP_CONFLICT')load();Alert.alert(text("ऑर्डर देता आली नाही", "Could not place order"),getError(error,text("ऑर्डर पूर्ण झाली नाही. नेटवर्क तपासून पुन्हा प्रयत्न करा.", "Check your connection and try again.")));}
    finally{setBusy(false);}
  };
  return <SafeAreaView edges={['top']} style={common.screen}>
  <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <View style={styles.checkoutHeader}><Pressable accessibilityRole="button" accessibilityLabel={text("दुकानात परत जा", "Return to store")} onPress={()=>router.replace('/(tabs)')} style={styles.backButton}><FigmaIcon name="checkout_back" style={styles.checkoutBackIcon}/></Pressable><View style={{flex:1}}><Text style={styles.checkoutTitle}>{text("टोपली आणि ऑर्डर", "Cart & checkout")}</Text><Text style={styles.checkoutSubtitle}>{text("तुमच्या वस्तू तपासा", "Review your items")}</Text></View><View style={styles.signedBadge}><Text style={styles.signedText}>{text("साइन इन", "Sign in")}</Text></View></View>
    <View style={styles.basketHeading}><Text style={common.sectionTitle}>{text("तुमची टोपली", "Your cart")}</Text><Text style={common.muted}>{items.length}{text(" वस्तू", " items")}</Text></View>
    {loading?<Text style={common.muted}>{text("टोपली लोड होत आहे…", "Loading cart…")}</Text>:loadError?<RetryState title={text("टोपली लोड झाली नाही", "Could not load cart")} message={loadError} retryLabel={text("पुन्हा प्रयत्न करा", "Retry")} onRetry={load} loading={loading}/>:!items.length?<View style={[common.card,{gap:10}]}><Text style={common.sectionTitle}>{text("टोपली रिकामी आहे", "Your cart is empty")}</Text><Text style={common.body}>{text("रोजच्या गरजेच्या वस्तू इथे जोडा.", "Add your everyday essentials here.")}</Text><ActionButton title={text("वस्तू पहा", "Browse items")} onPress={()=>router.push('/(tabs)/categories')}/></View>:<>
      {items.map(item=><View key={item.cart_item_id} style={[common.card,styles.item]}><View style={styles.cartItemTop}>{item.image_url?<Image source={{uri:resolveMediaUrl(item.image_url, process.env.EXPO_PUBLIC_API_URL)}} accessibilityLabel={(language==='hi' && item.product_name_hi)||(language==='mr' && item.product_name_mr)||item.product_name} style={styles.cartItemImage} resizeMode="cover"/>:<View style={styles.cartItemImage}><Ionicons name="basket-outline" size={23} color={colors.pine}/></View>}<View style={{flex:1,gap:3}}><Text style={styles.itemName}>{(language==='hi' && item.product_name_hi)||(language==='mr' && item.product_name_mr)||item.product_name}</Text><Text style={common.muted}>{item.brand?`${item.brand} · `:''}{item.size||text("पॅक", "Pack")}</Text></View><Text style={styles.lineTotal}>{money(Number(item.unit_price)*Number(item.quantity))}</Text></View><View style={styles.cartItemFooter}><Pressable accessibilityRole="button" onPress={()=>saveForLater(item)} style={styles.textAction}><Text style={styles.textActionText}>{text("नंतरसाठी ठेवा", "Save for later")}</Text></Pressable><Pressable accessibilityRole="button" onPress={()=>updateQty(item,0)} style={styles.textAction}><Text style={styles.removeText}>{text("काढा", "Remove")}</Text></Pressable><View style={styles.qty}><Pressable accessibilityRole="button" accessibilityLabel={text("वस्तू एकाने कमी करा", "Decrease quantity")} onPress={()=>updateQty(item,Number(item.quantity)-1)} style={({pressed})=>[styles.qtyBtn,pressed&&styles.qtyBtnPressed]}><Ionicons name="remove" size={18} color={colors.forest}/></Pressable><Text style={styles.qtyText}>{item.quantity}</Text><Pressable accessibilityRole="button" accessibilityLabel={text("वस्तू एकाने वाढवा", "Increase quantity")} onPress={()=>updateQty(item,Number(item.quantity)+1)} style={({pressed})=>[styles.qtyBtn,pressed&&styles.qtyBtnPressed]}><Ionicons name="add" size={18} color={colors.forest}/></Pressable></View></View></View>)}
      {savedItems.length>0&&<View style={styles.savedPanel}><Text style={styles.savedTitle}>{text("नंतरसाठी जतन केलेल्या वस्तू", "Saved for later")}</Text>{savedItems.map(item=><View key={item.id} style={styles.savedRow}><View style={{flex:1}}><Text style={styles.itemName}>{item.product_name}</Text><Text style={common.muted}>{item.size||text("पॅक", "Pack")} · {money(item.unit_price)}</Text></View><Pressable accessibilityRole="button" onPress={()=>moveSavedToCart(item)} style={styles.savedAction}><Text style={styles.savedActionText}>{text("टोपलीत घ्या", "Move to cart")}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={text("जतन केलेली वस्तू काढा", "Remove saved item")} onPress={()=>removeSaved(item)} hitSlop={8}><FigmaIcon name="checkout_remove" style={styles.checkoutRemoveIcon}/></Pressable></View>)}</View>}
      <Offers language={language} offers={summary?.offers} code={couponApplied} apply={code=>{setCouponDraft(code);setCouponApplied(code);setCouponMessage('')}}/>
      {Number(summary?.savings_total)>0&&<Text style={styles.couponSaving}>{text('एकूण बचत','Total savings','कुल बचत')} ₹{summary.savings_total}</Text>}
      <View style={common.card}><Text style={common.sectionTitle}>{text("कूपन लागू करा", "Apply coupon")}</Text><View style={styles.couponRow}><TextInput accessibilityLabel={text("कूपन कोड", "Coupon code")} value={couponDraft} onChangeText={value=>{setCouponDraft(value);setCouponMessage('');if(value.trim().toUpperCase()!==couponApplied)setCouponApplied('');}} placeholder={text("दुकानाचा कूपन कोड", "Store coupon code")} autoCapitalize="characters" style={styles.couponInput}/><Pressable accessibilityRole="button" onPress={applyCoupon} disabled={busy} style={[styles.couponButton,busy&&{opacity:0.6}]}><Text style={styles.couponButtonText}>{couponApplied?text("लागू", "Applied"):text("तपासा", "Check")}</Text></Pressable></View>{couponMessage? <Text style={[styles.couponMessage,couponApplied&&summary?.coupon_valid&&styles.couponValid]}>{couponMessage}</Text>:null}</View>
      <View style={common.card}><Text style={common.sectionTitle}>{text("घेण्याचा पर्याय", "Fulfilment")}</Text><View style={styles.optionRow}>{[['pickup',text("दुकानातून घ्या", "Store pickup")],...(deliveryEnabled?[['delivery',text("घरपोच", "Delivery")]]:[])].map(([value,label])=><Pressable key={value} onPress={()=>setFulfillment(value)} style={[styles.option,fulfillment===value&&styles.selected]}><Ionicons name={value==='delivery'?'bicycle-outline':'storefront-outline'} size={20} color={fulfillment===value?colors.paprika:colors.muted}/><Text style={[styles.optionText,fulfillment===value&&styles.optionSelected]}>{label}</Text></Pressable>)}</View>
        {fulfillment==='pickup'&&<PickupChoices slots={pickups} selected={pickup} onSelect={setPickup}/>}
        {fulfillment==='delivery'?<View style={{gap:9,marginTop:12}}>{areas.length&&runs.length?<><Text style={common.body}>{text("डिलिव्हरी क्षेत्र निवडा", "Select delivery area")}</Text>{areas.map(area=><Pressable key={area.delivery_area_id} accessibilityRole="button" onPress={()=>{setAreaId(area.delivery_area_id);set('village',area.village_name)}} style={[styles.run,String(areaId)===String(area.delivery_area_id)&&styles.runSelected]}><Text style={styles.runText}>{area.village_name} · {area.pincode}{Number(area.minimum)>0?' · '+text('किमान','Minimum','न्यूनतम')+' ₹'+area.minimum:''}{area.fixed_fee!=null&&` · ₹${Number(area.fixed_fee)}`}{area.free_above!=null&&` · ${text('मोफत वितरण किमान','Free from')} ₹${Number(area.free_above)}`}</Text></Pressable>)}<Text style={common.muted}>{text("डिलिव्हरी वेळ", "Delivery time")}</Text>{runs.map(slot=><Pressable key={`${slot.delivery_run_id}-${slot.date}`} onPress={()=>setRun(slot)} style={[styles.run,run?.delivery_run_id===slot.delivery_run_id&&run?.date===slot.date&&styles.runSelected]}><Text style={[styles.runText,run?.delivery_run_id===slot.delivery_run_id&&run?.date===slot.date&&styles.runTextSelected]}>{slot.date} · {slot.time}</Text></Pressable>)}</>:<Notice error>{text("डिलिव्हरी क्षेत्र किंवा वेळ उपलब्ध नाही. दुकानातून घेण्याचा पर्याय वापरा.", "No delivery area or time available. Choose pickup.")}</Notice>}</View>:<Text style={[common.muted,{marginTop:10}]}>{text("दुकानातून रोख पैसे देऊन वस्तू घ्या.", "Collect your order at the store.")}</Text>}
      </View>
      <View style={common.card}><Text style={common.sectionTitle}>{text("नाव आणि पत्ता", "Contact and address")}</Text><View style={{gap:10,marginTop:12}}><Field label={text("नाव", "Name")} value={form.name} onChangeText={v=>set('name',v)} autoCapitalize="words"/><Field label={text("फोन क्रमांक", "Phone number")} value={form.phone} onChangeText={v=>set('phone',v.replace(/[^0-9+]/g,'').slice(0,16))} keyboardType="phone-pad" maxLength={16}/>{fulfillment==='delivery'&&<><Field label={text("गाव", "Village")} value={form.village} onChangeText={v=>set('village',v)} autoCapitalize="words"/><Field label={text("ओळखण्याची खूण", "Landmark")} placeholder={text("उदा. मंदिराजवळ", "Near the temple")} value={form.landmark} onChangeText={v=>set('landmark',v)}/></>}</View></View>
      <View style={common.card}><Text style={common.sectionTitle}>{text("पेमेंट", "Payment")}</Text><View style={{gap:8,marginTop:10}}>{[['COD',text("रोख पैसे · डिलिव्हरी / पिकअप", "Cash on delivery or pickup")],...(paymentConfig.enabled?[['UPI',text("UPI · ऑनलाइन", "UPI online")]]:[]),['UDHARI',text("उधारी · मंजूर खाते", "Approved credit")]].map(([value,label])=><Pressable key={value} onPress={()=>setPay(value)} style={[styles.pay, pay===value&&styles.selected]}><FigmaIcon name={pay===value?'checkout_radio_selected':'checkout_radio_unselected'} style={styles.checkoutRadioIcon}/><Text style={styles.payLabel}>{label}</Text></Pressable>)}</View>{pay==='UDHARI'&&!account?.enabled&&<Notice error>{text("उधारी निवडण्यासाठी दुकान मालकाची मंजुरी आवश्यक आहे. उधारी विभागातून विनंती पाठवा.", "Request credit under Credit and wait for approval.")}</Notice>}</View>
      <View style={common.card}><Text style={common.sectionTitle}>{text("बिल तपशील", "Bill details")}</Text><View style={styles.bill}><Text style={common.body}>{text("वस्तूंची किंमत", "Items")}</Text><Text style={styles.amount}>{money(subtotal)}</Text></View>{couponApplied&&summary?.coupon_valid&&<View style={styles.bill}><Text style={common.body}>{text("कूपन बचत", "Coupon savings")}</Text><Text style={styles.couponSaving}>−{money(summary.coupon_savings)}</Text></View>}<View style={styles.bill}><Text style={common.body}>{text("डिलिव्हरी", "Delivery")}</Text><Text style={styles.amount}>{summary?.pricing_ready?money(summary.shipping_fee):text("किंमत उपलब्ध नाही", "Price unavailable")}</Text></View><View style={[styles.bill,{borderTopWidth:1,borderColor:colors.outline,paddingTop:10}]}><Text style={styles.total}>{text("एकूण", "Total")}</Text><Text style={styles.total}>{summary?.pricing_ready?money(summary.final_total):'—'}</Text></View><Text style={styles.small}>{text("अंतिम दर ऑर्डर देताना सर्व्हर तपासेल.", "Final prices are checked at checkout.")}</Text></View>
    </>}
  </ScrollView>
  {!loading&&!loadError&&items.length>0&&<View style={[styles.placeBar,{paddingBottom:Math.max(insets.bottom,9)}]}><View style={styles.placeTotal}><Text style={styles.placeTotalLabel}>{text("देय रक्कम", "Amount due")}</Text><Text style={styles.placeTotalAmount}>{summary?.pricing_ready?money(summary.final_total):'—'}</Text></View><FlashyPurchaseButton onPress={order} busy={busy} disabled={busy||(fulfillment==='pickup'&&!pickup)||!summary?.pricing_ready||(pay==='UDHARI'&&!account?.enabled)}/> </View>}
  </SafeAreaView>;
}
const styles=StyleSheet.create({scroll:{flex:1},content:{padding:space.base,paddingBottom:24,gap:14},checkoutHeader:{minHeight:54,flexDirection:'row',alignItems:'center',gap:10,borderBottomWidth:1,borderColor:colors.outline,paddingBottom:10},backButton:{width:40,height:40,borderRadius:8,borderWidth:1,borderColor:colors.outline,backgroundColor:'#FFFFFF',alignItems:'center',justifyContent:'center'},checkoutBackIcon:{width:20,height:20},checkoutRemoveIcon:{width:16,height:16},checkoutRadioIcon:{width:18,height:18},checkoutTitle:{fontFamily:'InstrumentSans_700Bold',fontSize:18,color:colors.ink},checkoutSubtitle:{fontFamily:'Alata_400Regular',fontSize:11,color:colors.muted},signedBadge:{borderRadius:12,backgroundColor:colors.mint,paddingHorizontal:8,paddingVertical:4},signedText:{fontFamily:'InstrumentSans_700Bold',fontSize:10,color:colors.pine},basketHeading:{flexDirection:'row',justifyContent:'space-between',alignItems:'baseline'},item:{gap:8},cartItemTop:{flexDirection:'row',alignItems:'center',gap:10},cartItemImage:{width:56,height:56,borderWidth:1,borderColor:colors.outline,borderRadius:8,backgroundColor:colors.canvas,alignItems:'center',justifyContent:'center',overflow:'hidden'},cartItemFooter:{minHeight:40,borderTopWidth:1,borderColor:colors.outline,paddingTop:7,flexDirection:'row',alignItems:'center',gap:10},textAction:{paddingVertical:4},textActionText:{fontFamily:'Alata_400Regular',fontSize:11,color:colors.pine},removeText:{fontFamily:'Alata_400Regular',fontSize:11,color:colors.paprika},itemName:{fontFamily:'InstrumentSans_700Bold',fontSize:14,lineHeight:19,color:colors.ink},qty:{marginLeft:'auto',flexDirection:'row',alignItems:'center',gap:4,borderWidth:1,borderColor:colors.outline,borderRadius:10,backgroundColor:colors.mint,padding:2},qtyBtn:{width:36,height:36,alignItems:'center',justifyContent:'center',borderRadius:8,backgroundColor:'#FFFFFF'},qtyBtnPressed:{backgroundColor:'#E5EFDA',transform:[{scale:0.9}]},qtyText:{minWidth:24,textAlign:'center',fontFamily:'SplineSansMono_400Regular',fontSize:13,fontWeight:'700',color:colors.forest},lineTotal:{fontFamily:'SplineSansMono_400Regular',fontSize:14,color:colors.ink},savedPanel:{borderWidth:1,borderColor:colors.outline,borderRadius:12,backgroundColor:colors.mint,padding:12,gap:8},savedTitle:{fontFamily:'InstrumentSans_700Bold',fontSize:14,color:colors.ink},savedRow:{minHeight:42,flexDirection:'row',alignItems:'center',gap:8,borderTopWidth:1,borderColor:colors.outline,paddingTop:7},savedAction:{minHeight:30,paddingHorizontal:8,justifyContent:'center'},savedActionText:{fontFamily:'InstrumentSans_700Bold',fontSize:11,color:colors.paprika},couponRow:{flexDirection:'row',gap:8,marginTop:10},couponInput:{flex:1,minHeight:42,borderWidth:1,borderColor:colors.outline,borderRadius:8,backgroundColor:'#FFFFFF',paddingHorizontal:10,color:colors.ink,fontFamily:'SplineSansMono_400Regular',fontSize:13},couponButton:{minWidth:76,minHeight:42,alignItems:'center',justifyContent:'center',borderRadius:8,backgroundColor:colors.mint,paddingHorizontal:12},couponButtonText:{fontFamily:'InstrumentSans_700Bold',fontSize:13,color:colors.pine},couponMessage:{fontFamily:'Alata_400Regular',fontSize:12,color:colors.paprika,marginTop:7},couponValid:{color:colors.pine},couponSaving:{fontFamily:'SplineSansMono_400Regular',fontSize:14,color:colors.pine},optionRow:{flexDirection:'row',gap:8,marginTop:10},option:{flex:1,minHeight:58,alignItems:'center',justifyContent:'center',gap:4,borderWidth:1,borderColor:colors.outline,borderRadius:10,backgroundColor:'#FFFFFF'},selected:{borderColor:colors.forest,backgroundColor:colors.mint},optionText:{fontSize:13,fontWeight:'700',color:colors.ink},optionSelected:{color:colors.forest},run:{borderWidth:1,borderColor:colors.outline,borderRadius:8,padding:10,backgroundColor:'#FFFFFF'},runSelected:{borderColor:colors.forest,backgroundColor:colors.mint},runText:{fontSize:14,color:colors.ink},runTextSelected:{color:colors.forest,fontWeight:'700'},pay:{flexDirection:'row',alignItems:'center',gap:10,borderWidth:1,borderColor:colors.outline,borderRadius:9,padding:11,backgroundColor:'#FFFFFF'},payLabel:{color:colors.ink,fontSize:14,fontWeight:'600'},bill:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:10},amount:{fontFamily:'SplineSansMono_400Regular',fontSize:14,color:colors.ink},total:{fontFamily:'InstrumentSans_700Bold',fontSize:18,color:colors.pine},small:{color:colors.muted,fontSize:12,marginTop:10},placeBar:{minHeight:68,borderTopWidth:1,borderColor:colors.outline,backgroundColor:colors.canvas,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:16,paddingVertical:9},placeTotal:{minWidth:78},placeTotalLabel:{fontFamily:'Alata_400Regular',fontSize:11,color:colors.muted},placeTotalAmount:{fontFamily:'SplineSansMono_400Regular',fontSize:17,color:colors.ink},placeButton:{flex:1,minHeight:48,backgroundColor:colors.forest,borderWidth:1,borderColor:'#A3D977',borderRadius:12,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,overflow:'hidden',shadowColor:'#173F35',shadowOffset:{width:0,height:4},shadowOpacity:0.28,shadowRadius:8,elevation:4},placeButtonShimmer:{position:'absolute',top:0,bottom:0,left:0,width:72,backgroundColor:'rgba(163, 217, 119, 0.28)'},placeButtonText:{fontFamily:'InstrumentSans_700Bold',fontSize:15,color:'#FFFFFF'}});
