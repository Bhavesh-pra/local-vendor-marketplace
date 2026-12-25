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
  const [saved,setSaved]=useState(null);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{api.get('/me/profile').then(({data})=>setForm(data)).catch(()=>setMessage('Could not load saved address.'));},[]);
  const submit=async event=>{
    event.preventDefault();setBusy(true);setMessage('');
    try{const {data}=await api.put('/me/profile',form);setSaved(null);setForm(data);setMessage(label('Address saved.','पत्ता जतन झाला.','पता सहेजा गया।'));}
    catch(err){setMessage(err.response?.data?.message||label('Could not save address.','पत्ता जतन झाला नाही.','पता नहीं सहेजा गया।'));}
    finally{setBusy(false);}
  };
  return <section className="profile-page__details" aria-label={label('Contact and address','संपर्क आणि पत्ता','संपर्क और पता')}>
    <h2 className="profile-page__section-title">{label('Contact and address','संपर्क आणि पत्ता','संपर्क और पता')}</h2>
    {message&&<p role="status">{message}</p>}
    {form && !saved && <div style={{display:'grid',gap:10,overflowWrap:'anywhere'}}>
      <strong>{form.email}</strong>
      <address style={{fontStyle:'normal'}}>{fields.map(([key])=>form[key]).filter(Boolean).join(' · ') || label('Add your address','पत्ता जोडा','अपना पता जोड़ें')}</address>
      <button type="button" className="variant-pill active" onClick={()=>{setSaved(form);setMessage('')}}>{label('Edit address','पत्ता बदला','पता बदलें')}</button>
    </div>}
    {form&&saved&&<form onSubmit={submit} style={{display:'grid',gap:12,maxWidth:440}}>
      <p>{label('Email','ईमेल','ईमेल')} · {form.email}</p>
      {fields.map(([key,en,mr,hi])=><label key={key}>{label(en,mr,hi)}<input style={{display:'block',width:'100%',padding:10}} value={form[key]||''} maxLength={key==='postal_code'?12:160} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}
      <button type="submit" disabled={busy}>{busy?label('Saving…','जतन करत आहे…','सहेज रहे हैं…'):label('Save contact and address','संपर्क आणि पत्ता जतन करा','संपर्क और पता सहेजें')}</button>
      <button type="button" disabled={busy} onClick={()=>{setForm(saved);setSaved(null);setMessage('')}}>{label('Cancel','रद्द करा','रद्द करें')}</button>
    </form>}
  </section>;
}
