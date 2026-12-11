import { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { api, getError } from '../api';
import { colors, radius } from '../theme';
import { useLanguage } from '../LanguageContext';
import { FigmaIcon } from './FigmaIcon';

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function ProductTile({ product, cartItem, onQuantity, onAdded, compact = false }) {
  const { language, text } = useLanguage();
  const [busy, setBusy] = useState(false);
  const quantity = Number(cartItem?.quantity || 0);
  const stock = Number(product.total_stock ?? product.available_stock ?? 0);
  const isDemo = String(product.sku || '').startsWith('DEMO-GROCERY-');
  const available = stock > 0 && !isDemo;
  const productName = language === 'mr' ? product.product_name_mr || product.product_name : product.product_name;

  const change = async nextQuantity => {
    if (busy || !available) return;
    setBusy(true);
    try {
      if (onQuantity) await onQuantity(nextQuantity);
      else if (nextQuantity > 0) {
        const { data: carts } = await api.get('/carts/');
        const active = Array.isArray(carts) ? carts.find(item => item.status === 'active') : null;
        const { data: cart } = active ? { data: active } : await api.post('/carts/');
        if (!product.variant_id) throw new Error(text('या वस्तूचा प्रकार उपलब्ध नाही.', 'This item is not available to add.'));
        await api.post('/cart-items/', { cart_id: cart.cart_id, product_id: product.product_id, variant_id: product.variant_id, quantity: nextQuantity });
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
  return <View style={[styles.card, compact && styles.compact]}>
    <View style={styles.detailsRow}>
      <View style={styles.imageWrap}>
        {product.image_url ? <Image source={{ uri: product.image_url }} accessibilityLabel={productName} style={styles.image} resizeMode="cover" /> : <Feather name="shopping-bag" size={25} color={colors.pine} />}
      </View>
      <View style={styles.details}>
        <View style={styles.namePriceRow}>
          <View style={styles.nameBlock}>
            {product.brand ? <Text style={styles.brand} numberOfLines={1}>{product.brand}</Text> : null}
            <Text style={styles.name} numberOfLines={2}>{productName}</Text>
          </View>
          <Text style={styles.price}>{money(product.selling_price)}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.stock, available && styles.stockAvailable, !available && styles.stockUnavailable]} numberOfLines={1}>
            {isDemo ? text('डेमो · विक्रीसाठी नाही', 'Demo · not for sale') : available ? stock <= 3 ? text(`फक्त ${stock} शिल्लक`, `Only ${stock} left`) : text('उपलब्ध', 'In stock') : text('सध्या उपलब्ध नाही', 'Out of stock')}
          </Text>
          {hasRating && <View style={styles.rating}><FigmaIcon name="storefront_rating" style={styles.ratingIcon} /><Text style={styles.ratingText}>{rating.toFixed(1)}</Text></View>}
        </View>
        <Text style={styles.pack} numberOfLines={1}>{pack || text('पॅक माहिती नाही', 'Pack size not listed')}</Text>
      </View>
    </View>
    <View style={styles.footer}>
      <View style={styles.packChip}><Text style={styles.packChipText}>{pack || text('पॅक', 'Pack')}</Text></View>
      {quantity > 0 ? <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel={text('एक कमी करा', 'Decrease quantity')} accessibilityState={{ disabled: busy }} disabled={busy} onPress={() => change(quantity - 1)} hitSlop={4} style={styles.stepperButton}><FigmaIcon name="storefront_minus" style={styles.stepperIcon} /></Pressable>
        <Text accessibilityLabel={`${quantity}`} style={styles.quantity}>{quantity}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={text('एक वाढवा', 'Increase quantity')} accessibilityState={{ disabled: busy }} disabled={busy || quantity >= 99} onPress={() => change(quantity + 1)} hitSlop={4} style={styles.stepperButton}><FigmaIcon name="storefront_plus" style={styles.stepperIcon} /></Pressable>
      </View> : <Pressable accessibilityRole="button" accessibilityLabel={`${text('टोपलीत जोडा', 'Add to basket')}: ${productName}`} accessibilityState={{ disabled: !available || busy }} onPress={() => change(1)} disabled={!available || busy} style={[styles.addButton, (!available || busy) && styles.disabled]}>
        <Feather name="plus" size={17} color="#FFFFFF" /><Text style={styles.addText}>{busy ? text('थांबा…', 'Wait…') : text('जोडा', 'Add')}</Text>
      </Pressable>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  card: { width: '100%', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.outline, borderRadius: radius.card, padding: 12, gap: 10 },
  compact: { width: 164 }, detailsRow: { minHeight: 80, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  imageWrap: { width: 80, height: 80, flexShrink: 0, borderWidth: 1, borderColor: colors.outline, borderRadius: 8, backgroundColor: colors.canvas, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, image: { width: '100%', height: '100%' },
  details: { flex: 1, minWidth: 0, gap: 5 }, namePriceRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 7 }, nameBlock: { flex: 1, minWidth: 0 }, brand: { fontFamily: 'InstrumentSans_700Bold', fontSize: 11, lineHeight: 14, color: colors.muted }, name: { fontFamily: 'InstrumentSans_700Bold', fontSize: 15, lineHeight: 19, color: colors.ink }, price: { flexShrink: 0, fontFamily: 'SplineSansMono_400Regular', fontSize: 14, lineHeight: 19, color: colors.ink },
  metaRow: { minHeight: 19, flexDirection: 'row', alignItems: 'center', gap: 7 }, stock: { overflow: 'hidden', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, fontFamily: 'InstrumentSans_700Bold', fontSize: 10, lineHeight: 14 }, stockAvailable: { color: colors.pine, backgroundColor: colors.mint }, stockUnavailable: { color: colors.unavailable, backgroundColor: '#F8DBD4' }, rating: { flexDirection: 'row', alignItems: 'center', gap: 3 }, ratingIcon: { width: 14, height: 14 }, ratingText: { fontFamily: 'SplineSansMono_400Regular', fontSize: 11, color: colors.muted }, pack: { color: colors.muted, fontFamily: 'Alata_400Regular', fontSize: 11, lineHeight: 15 },
  footer: { minHeight: 40, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderColor: colors.outline, paddingTop: 8, gap: 8 }, packChip: { maxWidth: '58%', minHeight: 30, justifyContent: 'center', borderWidth: 1, borderColor: colors.outline, backgroundColor: '#FFF0EE', borderRadius: 8, paddingHorizontal: 9 }, packChipText: { fontFamily: 'SplineSansMono_400Regular', fontSize: 11, color: colors.paprika }, addButton: { minWidth: 76, minHeight: 38, borderRadius: 8, backgroundColor: colors.paprika, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 9 }, addText: { color: '#FFFFFF', fontFamily: 'InstrumentSans_700Bold', fontSize: 13 }, disabled: { backgroundColor: '#806D69' },
  stepper: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.paprika, borderRadius: 8, overflow: 'hidden' }, stepperButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }, stepperIcon: { width: 16, height: 16 }, quantity: { minWidth: 26, color: '#FFFFFF', textAlign: 'center', fontFamily: 'SplineSansMono_400Regular', fontSize: 13 },
});
