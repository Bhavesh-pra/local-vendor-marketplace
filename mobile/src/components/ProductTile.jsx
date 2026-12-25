import { Watch } from '../Deals';
import { choosePack, unitPrice } from '../packs.mjs';
import { useRouter } from 'expo-router';
import { addPack } from '../basket';
import { useRef, useState } from 'react';
import { Alert, Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { api, getError } from '../api';
import { colors, radius } from '../theme';
import { useLanguage } from '../LanguageContext';
import { FigmaIcon } from './FigmaIcon';
import { resolveMediaUrl } from '../mediaUrl.mjs';

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function ProductTile({ product: item, cartItems, cartItem: original, onQuantity, onAdded }) {
  const [packId,setPackId] = useState(null);
  const product = choosePack(item,packId);
  const cartItem = cartItems ? cartItems.find(row=>String(row.variant_id)===String(product.variant_id)) : original;
  const router = useRouter();
  const { language, text } = useLanguage();
  const [busy, setBusy] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const qtyScale = useRef(new Animated.Value(1)).current;
  const quantity = Number(cartItem?.quantity || 0);
  const stock = Number(product.total_stock ?? product.available_stock ?? 0);
  const isDemo = String(product.sku || '').startsWith('DEMO-GROCERY-');
  const available = stock > 0 && !isDemo && product.product_status === 'active';
  const productName = language === 'hi' && product.product_name_hi || (language === 'mr' ? product.product_name_mr || product.product_name : product.product_name);

  const animatePress = (toValue) => {
    Animated.spring(scaleAnim, {
      toValue,
      useNativeDriver: true,
      speed: 28,
      bounciness: 6,
    }).start();
  };

  const pulseQty = () => {
    Animated.sequence([
      Animated.spring(qtyScale, { toValue: 1.25, useNativeDriver: true, speed: 40, bounciness: 10 }),
      Animated.spring(qtyScale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 6 }),
    ]).start();
  };

  const change = async nextQuantity => {
    if (busy || (!available && nextQuantity >= quantity)) return;
    pulseQty();
    setBusy(true);
    try {
      if (onQuantity) await onQuantity(nextQuantity,product,cartItem);
      else if (nextQuantity > 0) {
        const {data} = await api.get('/products/' + product.product_id);
        const variant = data.variants.find(v=>v.variant_id===product.variant_id) || data.variants.find(v=>v.status==='active' && v.available_stock>0);
        await addPack(data,variant,nextQuantity);
        if (onAdded) onAdded();
        else Alert.alert(text('टोपलीत जोडले', 'Added to basket'), productName);
      }
    } catch (error) {
      const message = getError(error);
      if (onAdded) onAdded(message);
      else Alert.alert(text('टोपली बदलता आली नाही', 'Could not update basket'), message);
    } finally {
      setBusy(false);
    }
  };

  const pack = product.pack_size ? `${product.pack_size} ${product.pack_unit || ''}`.trim() : product.size_or_quantity;
  const rating = Number(product.average_rating || 0);
  const hasRating = Number(product.reviews_count || 0) > 0 && rating > 0;
  const listMrp = Number(product.mrp || product.compare_at_price || 0);
  const showMrp = listMrp > Number(product.selling_price || 0);
  const discountPct = showMrp ? Math.round(((listMrp - Number(product.selling_price)) / listMrp) * 100) : 0;
  const stockLabel = isDemo
    ? text('डेमो', 'Demo')
    : !available ? text('संपले', 'Out of stock')
      : stock <= 3 ? text('फक्त ' + stock + ' शिल्लक', 'Only ' + stock + ' left', 'केवल ' + stock + ' बाकी') : '';

  return <Animated.View style={[styles.card, { transform: [{ scale: scaleAnim }] }]}>
    <Pressable
      accessibilityRole="button"
      onPressIn={() => animatePress(0.98)}
      onPressOut={() => animatePress(1)}
      onPress={() => router.push({ pathname: '/product', params: { id: product.product_id, pack: product.variant_id } })}
      style={styles.details}
    >
      <View style={styles.imageWrap}>
        {product.image_url
          ? <Image source={{ uri: resolveMediaUrl(product.image_url, process.env.EXPO_PUBLIC_API_URL) }} style={styles.image} resizeMode="contain" />
          : <Feather name="shopping-bag" size={28} color={colors.forest} />}

        {discountPct >= 5 ? (
          <View style={[styles.badge, styles.badgeOffer]}><Text style={styles.badgeOfferText}>{discountPct}% OFF</Text></View>
        ) : !!stockLabel ? (
          <View style={[styles.badge, !available ? styles.badgeMuted : styles.badgeAmber]}>
            <Text style={[styles.badgeText, !available ? styles.badgeMutedText : styles.badgeAmberText]}>{stockLabel}</Text>
          </View>
        ) : null}

        {!!pack && (
          <View style={styles.packPill}><Text style={styles.packPillText} numberOfLines={1}>{pack}</Text></View>
        )}

        {available && (
          <View style={styles.leafAccent} pointerEvents="none">
            <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
              <Path d="M19 3C11.5 3.5 6.2 8.2 5 16.5C12.5 16.5 18 11.4 19 3Z" fill="#A3D977" fillOpacity={0.55} />
            </Svg>
          </View>
        )}
      </View>

      <View style={styles.textBlock}>
        {!!product.brand && <Text style={styles.brand} numberOfLines={1}>{product.brand}</Text>}
        <Text style={styles.name} numberOfLines={2}>{productName}</Text>
        {hasRating && (
          <View style={styles.rating}>
            <FigmaIcon name="storefront_rating" style={styles.ratingIcon} />
            <Text style={styles.ratingText}>{rating.toFixed(1)}</Text>
            {Number(product.reviews_count || 0) >= 5 && <Text style={styles.reviewsText}>({product.reviews_count})</Text>}
          </View>
        )}
      </View>
    </Pressable>

    {!isDemo&&item.packs?.filter(p=>!Number(p.available_stock)).map(p=><View key={p.variant_id}><Text>{p.size}</Text><Watch id={p.variant_id} language={language}/></View>)}
    {!!product.variant_id && <Pressable accessibilityRole="button" style={{paddingVertical:10}} onPress={()=>router.push({pathname:'/shopping',params:{pack:product.variant_id}})}>
      <Text style={{fontWeight:'700',color:colors.forest}}>♡ {language==='hi'?'पसंदीदा':language==='mr'?'आवडत्या वस्तू':'Favourites'}</Text>
    </Pressable>}
    {item.packs?.length > 1 && <View style={{flexDirection:'row',flexWrap:'wrap',gap:4}}>
      {item.packs.map(p=>{
        const selected = p.variant_id===product.variant_id;
        return <Pressable key={p.variant_id} accessibilityRole="radio" accessibilityState={{checked:selected}}
          disabled={busy || !Number(p.available_stock)} onPress={()=>setPackId(p.variant_id)}
          style={{borderRadius:9,paddingHorizontal:8,minHeight:40,justifyContent:'center',opacity:Number(p.available_stock)?1:0.45,
            backgroundColor:selected?colors.forest:colors.mint}}>
          <Text style={{fontSize:13,color:selected?'white':colors.forest}}>{p.size}</Text>
        </Pressable>;
      })}
    </View>}
    {!!unitPrice(pack,product.selling_price) && <Text style={{fontSize:12,color:colors.muted}}>{unitPrice(pack,product.selling_price)}</Text>}
    <View style={styles.footer}>
      <View style={styles.priceWrap}>
        <Text style={styles.price}>{money(product.selling_price)}</Text>
        {showMrp && <Text style={styles.mrp}>{money(listMrp)}</Text>}
      </View>
      {quantity > 0 ? <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel={text('एक कमी करा', 'Decrease quantity')} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => change(quantity - 1)} hitSlop={4} style={({ pressed }) => [styles.stepperButton, pressed && styles.stepperBtnPressed]}><FigmaIcon name="storefront_minus" style={styles.stepperIcon} /></Pressable>
        <Animated.Text accessibilityLabel={`${quantity}`} style={[styles.quantity, { transform: [{ scale: qtyScale }] }]}>{quantity}</Animated.Text>
        <Pressable accessibilityRole="button" accessibilityLabel={text('एक वाढवा', 'Increase quantity')} accessibilityState={{ disabled: busy }} disabled={busy || quantity >= Math.min(stock, 99)} onPress={() => change(quantity + 1)} hitSlop={4} style={({ pressed }) => [styles.stepperButton, pressed && styles.stepperBtnPressed]}><FigmaIcon name="storefront_plus" style={styles.stepperIcon} /></Pressable>
      </View> : <Pressable accessibilityRole="button" accessibilityLabel={`${text('टोपलीत जोडा', 'Add to basket')}: ${productName}`} accessibilityState={{ disabled: !available || busy }} onPress={() => change(1)} disabled={!available || busy} style={({ pressed }) => [styles.addButton, pressed && styles.pressed, (!available || busy) && styles.disabled]}>
        <Feather name="plus" size={16} color="#A3D977" /><Text style={styles.addText}>{busy ? text('थांबा…', 'Wait…') : text('जोडा', 'Add')}</Text>
      </Pressable>}
    </View>
  </Animated.View>;
}

const styles = StyleSheet.create({
  card: { width: '48.5%', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.outline, borderRadius: 16, padding: 8, gap: 8, shadowColor: '#173F35', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 2 },
  details: { flex: 1, gap: 7 },
  imageWrap: { width: '100%', aspectRatio: 1, borderRadius: 12, backgroundColor: colors.canvas, padding: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' },
  image: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 6, left: 6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  badgeOffer: { backgroundColor: colors.amber },
  badgeOfferText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 10, color: '#FFFFFF' },
  badgeAmber: { backgroundColor: colors.amberBg, borderWidth: 1, borderColor: '#F3D299' },
  badgeAmberText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 10, color: colors.due },
  badgeMuted: { backgroundColor: '#F3F4F1', borderWidth: 1, borderColor: colors.outline },
  badgeMutedText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 10, color: colors.muted },
  packPill: { position: 'absolute', bottom: 6, right: 6, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: colors.outline },
  packPillText: { fontFamily: 'InstrumentSans_700Bold', fontSize: 10, color: colors.forest },
  leafAccent: { position: 'absolute', top: 6, right: 6 },
  textBlock: { gap: 3, paddingHorizontal: 2 },
  brand: { fontFamily: 'InstrumentSans_700Bold', fontSize: 10, color: colors.natural, textTransform: 'uppercase', letterSpacing: 0.4 },
  name: { fontFamily: 'InstrumentSans_700Bold', fontSize: 14, lineHeight: 18, color: colors.ink },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 1 },
  ratingIcon: { width: 12, height: 12 },
  ratingText: { color: colors.ink, fontFamily: 'InstrumentSans_700Bold', fontSize: 11 },
  reviewsText: { color: colors.muted, fontFamily: 'Alata_400Regular', fontSize: 11 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, paddingTop: 6, borderTopWidth: 1, borderColor: colors.outline, paddingHorizontal: 2 },
  priceWrap: { flexShrink: 1 },
  price: { fontFamily: 'SplineSansMono_400Regular', fontSize: 15, fontWeight: '700', color: colors.forest },
  mrp: { fontFamily: 'SplineSansMono_400Regular', fontSize: 10, color: colors.muted, textDecorationLine: 'line-through' },
  addButton: { minHeight: 44, borderRadius: 10, backgroundColor: colors.forest, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 11 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.94 }] },
  stepperBtnPressed: { backgroundColor: 'rgba(163, 217, 119, 0.22)', borderRadius: 8 },
  addText: { color: '#FFFFFF', fontFamily: 'InstrumentSans_700Bold', fontSize: 12 },
  disabled: { backgroundColor: '#9CA39E' },
  stepper: { minHeight: 44, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.forest, borderRadius: 10 },
  stepperButton: { width: 34, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepperIcon: { width: 14, height: 14 },
  quantity: { minWidth: 20, color: '#FFFFFF', textAlign: 'center', fontFamily: 'SplineSansMono_400Regular', fontSize: 12 },
});
