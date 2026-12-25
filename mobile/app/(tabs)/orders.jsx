import { PickupDetails } from '../../src/components/Pickup';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, getError, getSession } from '../../src/api';
import { ActionButton, common, PageTitle, RetryState } from '../../src/components/UI';
import { useLanguage } from '../../src/LanguageContext';
import { colors, space } from '../../src/theme';

const labels = {
  placed: ['ऑर्डर मिळाली', 'Placed'],
  pending: ['ऑर्डर मिळाली', 'Placed'],
  confirmed: ['ऑर्डर मान्य', 'Confirmed'],
  packed: ['पॅक केले', 'Packed'],
  ready_for_pickup: ['दुकानातून घेण्यासाठी तयार', 'Ready for pickup'],
  out_for_delivery: ['वाटेत आहे', 'Out for delivery'],
  completed: ['पूर्ण झाली', 'Completed'],
  returned: ['परत केली', 'Returned'],
  cancelled: ['रद्द झाली', 'Cancelled'],
  cash_collected: ['रोख रक्कम मिळाली', 'Cash collected'],
};
const payments = {
  paid: ['भरले', 'Paid'], pending: ['प्रलंबित', 'Pending'], failed: ['अयशस्वी', 'Failed'],
  refunded: ['परतावा दिला', 'Refunded'], partially_refunded: ['अंशतः परतावा', 'Partially refunded'],
};
const money = value => '₹' + Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 });

function OrderCard({ order }) {
  const navigation=useRouter();
  const { text, language } = useLanguage();
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const id = order.order_id;
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setError('');
    setDetails(null);
    Promise.all([api.get('/orders/' + id, options), api.get('/orders/' + id + '/events', options)])
      .then(([receipt, events]) => {
        if (!controller.signal.aborted) setDetails({ ...receipt.data, events: events.data });
      })
      .catch(err => { if (!controller.signal.aborted) setError(getError(err)); });
    return () => controller.abort();
  }, [id, order, open, retry]);

  const current = open && details ? details : order;
  const pickup = current.fulfillment_method === 'pickup';
  const method = current.payment_mode === 'udhari' ? text('उधारी', 'Udhari') : current.payment_method;
  const status = key => labels[key] ? text(...labels[key]) : key;
  const date = value => new Date(value).toLocaleString(language+'-IN');
  return <View style={[common.card, styles.stack]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.stack}>
      <View style={styles.row}>
        <Text style={styles.name}>#{order.order_number || id}</Text>
        <Text style={styles.amount}>{money(order.total_amount)}</Text>
      </View>
      <Text style={common.muted}>{date(order.created_at)} · {pickup ? text('पिकअप', 'Pickup') : text('डिलिव्हरी', 'Delivery')}</Text>
      <View style={styles.row}>
        <Text style={styles.status}>{status(current.status)}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} color={colors.forest} size={20}/>
      </View>
      <Text style={common.body}>{method} · {payments[current.payment_status] ? text(...payments[current.payment_status]) : current.payment_status}</Text>
      <Text style={common.muted}>{order.item_count} {text('वस्तू', 'items')} · {open ? text('तपशील लपवा', 'Hide details') : text('तपशील पहा', 'View details')}</Text>
    </Pressable>
    {order.status==='completed'&&<Pressable accessibilityRole="button" style={{paddingVertical:12}} onPress={()=>navigation.push({pathname:'/shopping',params:{order:id}})}><Text style={styles.name}>{text('पुन्हा खरेदी','Buy again','फिर से खरीदें')}  ›</Text></Pressable>}
    {open && (error ? <RetryState message={error} onRetry={() => setRetry(n => n + 1)}/> : !details ?
      <Text style={common.muted}>{text('लोड होत आहे…', 'Loading…')}</Text> :
      <View style={styles.section}>
        {pickup ? <PickupDetails order={details} reload={()=>setRetry(n=>n+1)}/> :
          details.delivery_run_time && <Text style={common.body}>{details.delivery_run_date} · {details.delivery_run_time} IST</Text>}
        {details.items.map(item => <View style={styles.row} key={item.order_item_id}>
          <Text style={styles.item}>{language === 'hi' && item.product_name_hi || language === 'mr' && item.product_name_mr || item.product_name} {[item.size, item.color].filter(Boolean).join(' · ')}{ '\n' }{item.quantity} × {money(item.unit_price)}</Text>
          <Text style={common.body}>{money(item.line_total)}</Text>
        </View>)}
        {Number(details.discount_amount) > 0 && <Text>{text('सवलत', 'Discount')} −{money(details.discount_amount)}</Text>}
        {Number(details.tax_amount) > 0 && <Text>{text('कर', 'Tax')} {money(details.tax_amount)}</Text>}
        {!pickup && <Text>{text('डिलिव्हरी शुल्क', 'Delivery fee')} {money(details.shipping_amount)}</Text>}
        <Text style={common.body}>{details.customer_name} · {details.customer_phone}</Text>
        {!pickup && <Text>{[details.address_line_1, details.delivery_landmark, details.delivery_village, details.delivery_pincode].filter(Boolean).join(', ')}</Text>}
        {!!details.notes && <Text>{details.notes}</Text>}
        <Text style={styles.name}>{text('ऑर्डर इतिहास', 'Order history')}</Text>
        {details.events.map((event, index) => <View key={index} style={styles.row}>
          <Text style={styles.item}>{status(event.event_type || event.status)}</Text>
          <Text style={common.muted}>{date(event.created_at)}</Text>
        </View>)}
      </View>)}
  </View>;
}

export default function Orders() {
  const { text } = useLanguage();
  const router = useRouter();
  const [orders, setOrders] = useState([]);
  const [guest, setGuest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const reload = () => setRefresh(value => value + 1);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError('');
      try {
        const session = await getSession();
        if (controller.signal.aborted) return;
        setGuest(!session);
        if (!session) return setOrders([]);
        const { data } = await api.get('/orders/my-orders', { signal: controller.signal });
        if (!Array.isArray(data)) throw new Error('Unexpected orders response');
        if (!controller.signal.aborted) setOrders(data);
      } catch (err) {
        if (!controller.signal.aborted) { setOrders([]); setError(getError(err)); }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => { controller.abort(); setOrders([]); };
  }, [refresh]));
  return <SafeAreaView edges={['top']} style={common.screen}><FlatList style={common.screen} contentContainerStyle={styles.content} data={orders}
    refreshing={loading} onRefresh={reload} keyExtractor={order => String(order.order_id)}
    ListHeaderComponent={<View style={{gap:10}}><PageTitle title={text('माझ्या ऑर्डर्स', 'My orders')} subtitle={text('ताजी स्थिती पाहण्यासाठी खाली ओढा', 'Pull down to refresh','रीफ्रेश करने के लिए नीचे खींचें')}/><ActionButton title={text('वितरण व मदत','Deliveries & help','डिलीवरी और मदद')} onPress={()=>router.push('/care')}/></View>}
    renderItem={({ item }) => <OrderCard order={item}/>}
    ListEmptyComponent={loading ? null : error ? <RetryState message={error} onRetry={reload}/> :
      guest ? <ActionButton title={text('प्रवेश करा', 'Sign in to view orders')} onPress={() => router.push('/login')}/> :
      <Text style={common.body}>{text('अजून ऑर्डर नाही', 'No orders yet')}</Text>}/></SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: space.base, gap: 14, paddingBottom: 36 },
  stack: { gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  name: { fontSize: 16, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  amount: { fontSize: 18, fontWeight: '800', color: colors.forest },
  status: { fontSize: 16, fontWeight: '700', color: colors.forest, flexShrink: 1 },
  item: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 21 },
  section: { borderTopWidth: 1, borderTopColor: colors.outline, paddingTop: 12, gap: 12 },
});
