import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ShoppingCart } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '../LanguageContext';
import { colors } from '../theme';

export function CartButton({ quantity }) {
  const router = useRouter();
  const { text } = useLanguage();
  const label = text('टोपली पहा', 'View cart');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={quantity == null ? label : `${label}, ${quantity}`}
      onPress={() => router.navigate('/(tabs)/cart')}
      style={({ pressed }) => [styles.button, pressed && { backgroundColor: colors.mint }]}
    >
      <ShoppingCart size={24} color={colors.forest} strokeWidth={2.2} />
      {quantity > 0 && (
        <View style={styles.badge}>
          <Text style={styles.count}>{quantity > 99 ? '99+' : quantity}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 12 },
  badge: { position: 'absolute', top: 0, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  count: { color: '#fff', fontSize: 11, fontWeight: '700', lineHeight: 15 },
});
