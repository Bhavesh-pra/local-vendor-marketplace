import { useEffect, useState } from 'react';
import api from '../../lib/axios.js';
import { useLanguage } from '../../context/useLanguage.js';

const fields = [
  ['phone','Phone','मोबाईल क्रमांक','मोबाइल नंबर'],
  ['address_line_1','Address line 1','पत्त्याची पहिली ओळ','पते की पहली पंक्ति'],
  ['address_line_2','Address line 2','पत्त्याची दुसरी ओळ','पते की दूसरी पंक्ति'],
  ['city','Village or city','गाव किंवा शहर','गाँव या शहर'],
  ['state','State','राज्य','राज्य'],
  ['postal_code','Postal code','पिन कोड','पिन कोड'],
];
export function CustomerAddress() {
  const {language} = useLanguage();
  const label=(en,mr,hi)=>({en,mr,hi})[language]||en;
  const [form,setForm]=useState(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{api.get('/me/profile').then(({data})=>setForm(data)).catch(()=>setMessage('Could not load saved address.'));},[]);
  const submit=async event=>{
    event.preventDefault();setBusy(true);setMessage('');
    try{const {data}=await api.put('/me/profile',form);setForm(data);setMessage(label('Address saved.','पत्ता जतन झाला.','पता सहेजा गया।'));}
    catch(err){setMessage(err.response?.data?.message||label('Could not save address.','पत्ता जतन झाला नाही.','पता नहीं सहेजा गया।'));}
    finally{setBusy(false);}
  };
  return <section className="profile-page__details" aria-label={label('Contact and address','संपर्क आणि पत्ता','संपर्क और पता')}>
    <h2 className="profile-page__section-title">{label('Contact and address','संपर्क आणि पत्ता','संपर्क और पता')}</h2>
    {message&&<p role="status">{message}</p>}
    {form&&<form onSubmit={submit} style={{display:'grid',gap:12,maxWidth:440}}>
      {fields.map(([key,en,mr,hi])=><label key={key}>{label(en,mr,hi)}<input style={{display:'block',width:'100%',padding:10}} value={form[key]||''} maxLength={key==='postal_code'?12:160} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}
      <button type="submit" disabled={busy}>{busy?label('Saving…','जतन करत आहे…','सहेज रहे हैं…'):label('Save contact and address','संपर्क आणि पत्ता जतन करा','संपर्क और पता सहेजें')}</button>
    </form>}
  </section>;
}
