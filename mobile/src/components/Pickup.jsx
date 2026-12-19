import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, getError } from '../api';
import { useLanguage } from '../LanguageContext';
import { ActionButton, common } from './UI';
import { colors } from '../theme';

export function PickupChoices({ slots = [], selected, onSelect }) {
  const { text } = useLanguage();
  return <View style={{gap:8,marginVertical:10}}>
    <Text style={common.sectionTitle}>{text('पिकअप वेळ','Pickup time')} · IST</Text>
    {!slots.length && <Text style={common.muted}>{text('वेळ उपलब्ध नाही','No pickup times available')}</Text>}
    {slots.map(slot => {
      const active = selected?.pickup_date===slot.pickup_date && selected?.pickup_time===slot.pickup_time;
      return <Pressable key={slot.pickup_date+slot.pickup_time} accessibilityRole="radio" accessibilityState={{checked:active}}
        style={{padding:13,borderWidth:1,borderRadius:10,borderColor:active?colors.forest:colors.outline,backgroundColor:active?colors.mint:colors.surface}}
        onPress={()=>onSelect(slot)}>
        <Text style={common.body}>{slot.pickup_date} · {slot.pickup_time}   {slot.remaining} {text('उपलब्ध','left')} {active?'✓':''}</Text>
      </Pressable>;
    })}
  </View>;
}

export function PickupDetails({ order, reload }) {
  const {text}=useLanguage();
  const [slots,setSlots]=useState(null);
  const [selected,select]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const change = async save => {
    setBusy(true); setError('');
    try {
      if (save) {
        await api.patch('/orders/'+order.order_id+'/pickup',selected);
        setSlots(null); reload();
      } else {
        const {data}=await api.get('/delivery/options');
        setSlots(data.pickups.filter(s=>s.pickup_time!==order.pickup_time || s.pickup_date!==order.pickup_date));
      }
    } catch(err) {setError(getError(err)); setSlots(null);}
    finally {select(null);setBusy(false);}
  };
  return <View style={{gap:8}}>
    {order.pickup_time && <Text style={common.sectionTitle}>{order.pickup_date} · {order.pickup_time} IST</Text>}
    {order.pickup_history?.slice(1).map(entry=><Text key={entry.changed_at} style={common.muted}>{entry.from_date} {entry.from_time} → {entry.pickup_date} {entry.pickup_time}</Text>)}
    {!!error && <Text>{error}</Text>}
    {['placed','pending','confirmed','packed','ready_for_pickup'].includes(order.status) && (slots ? <>
      <PickupChoices slots={slots} selected={selected} onSelect={select}/>
      <ActionButton title={text('वेळ निश्चित करा','Confirm new time')} disabled={!selected} loading={busy} onPress={()=>change(true)}/>
      <ActionButton secondary title={text('रद्द करा','Cancel')} disabled={busy} onPress={()=>{setSlots(null);select(null);}}/>
    </> : <ActionButton secondary title={text('पिकअप वेळ बदला','Reschedule pickup')} loading={busy} onPress={()=>change(false)}/>)}
  </View>;
}
