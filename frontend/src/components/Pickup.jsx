import { useState } from 'react';
import { useLanguage } from '../context/useLanguage.js';
import api from '../lib/axios.js';
import './Pickup.css';

export function PickupSelect({ slots = [], value, onChange, disabled }) {
  const {language} = useLanguage();
  const label = (en,mr,hi) => language==='mr'?mr:language==='hi'?hi:en;
  return <label className="pickup-select">
    {label('Pickup time','पिकअप वेळ','पिकअप समय')} · IST
    <select required disabled={disabled} value={value ? value.pickup_date+'|'+value.pickup_time : ''}
      onChange={event=>onChange(slots.find(s=>s.pickup_date+'|'+s.pickup_time===event.target.value))}>
      <option value="">{slots.length ? label('Select date and time','तारीख आणि वेळ निवडा','तारीख और समय चुनें') : label('No available times','वेळ उपलब्ध नाही','समय उपलब्ध नहीं')}</option>
      {slots.map(s=><option key={s.pickup_date+s.pickup_time} value={s.pickup_date+'|'+s.pickup_time}>
        {s.pickup_date} · {s.pickup_time} · {s.remaining} {label('left','उपलब्ध','शेष')}
      </option>)}
    </select>
  </label>;
}

export function PickupDetails({ order, reload }) {
  const [slots,setSlots] = useState(null);
  const [selected,select] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const { language } = useLanguage();
  if(order.fulfillment_method!=='pickup') return null;
  const label = (en,mr,hi) => language==='mr'?mr:language==='hi'?hi:en;
  const change = async save => {
    setBusy(true); setError('');
    try {
      if(save) {
        await api.patch('/orders/'+order.order_id+'/pickup',selected);
        setSlots(null); await reload();
      } else {
        const {data}=await api.get('/delivery/options');
        setSlots(data.pickups.filter(s=>s.pickup_time!==order.pickup_time||s.pickup_date!==order.pickup_date));
      }
    } catch(err) { setSlots(null); setError(err.response?.data?.message || 'Unable to update pickup. Please retry.'); }
    finally {select(null);setBusy(false);}
  };
  return <section className="pickup-panel">
    <strong>{label('Store pickup','दुकानातून घ्या','स्टोर पिकअप')} {order.pickup_time && (' · '+order.pickup_date+' · '+order.pickup_time+' IST')}</strong>
    {order.pickup_history?.slice(1).map(h=><small key={h.changed_at}>{h.from_date} {h.from_time} → {h.pickup_date} {h.pickup_time}</small>)}
    {error && <p role="alert">{error}</p>}
    {['pending','placed','confirmed','packed','ready_for_pickup'].includes(order.status) && (slots ? <>
      <PickupSelect slots={slots} value={selected} onChange={select} disabled={busy}/>
      <div><button type="button" disabled={busy||!selected} onClick={()=>change(true)}>{label('Confirm new time','वेळ निश्चित करा','समय तय करें')}</button>
      <button type="button" disabled={busy} onClick={()=>{setSlots(null);select(null);}}>{label('Cancel','रद्द करा','रद्द करें')}</button></div>
    </> : <button type="button" disabled={busy} onClick={()=>change(false)}>{label('Reschedule pickup','पिकअप वेळ बदला','पिकअप समय बदलें')}</button>)}
  </section>;
}
