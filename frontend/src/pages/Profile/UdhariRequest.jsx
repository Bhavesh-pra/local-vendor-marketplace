import { useEffect, useState } from 'react';
import api from '../../lib/axios.js';

export function UdhariRequest() {
  const [state,setState]=useState(null);
  const [form,setForm]=useState({customer_name:'',phone:'',village:'',landmark:''});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const load=()=>api.get('/udhari/me').then(({data})=>setState(data)).catch(()=>setError('Could not load Udhari status.'));
  useEffect(()=>{load();},[]);
  const submit=async event=>{
    event.preventDefault();setBusy(true);setError('');
    try{await api.post('/udhari/request',form);await load();}
    catch(err){setError(err.response?.data?.message||'Could not send your request.');}
    finally{setBusy(false);}
  };
  return <section className="profile-page__details" aria-label="Udhari allowance">
    <h2 className="profile-page__section-title">Udhari allowance</h2>
    {error&&<p role="alert">{error}</p>}
    {state?.enabled?<p>Approved. You can choose Udhari at checkout.</p>:
      state?.request?.status==='pending'?<p>Your request is waiting for the store owner.</p>:
      <form onSubmit={submit} style={{display:'grid',gap:12,maxWidth:420}}>
        <p>Request permission to buy on Udhari. The store owner will review it.</p>
        <label>Name<input required maxLength={120} value={form.customer_name} onChange={e=>setForm({...form,customer_name:e.target.value})}/></label>
        <label>Phone<input required type="tel" pattern="[0-9+]{10,16}" maxLength={16} value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
        <label>Village<input required maxLength={120} value={form.village} onChange={e=>setForm({...form,village:e.target.value})}/></label>
        <label>Landmark<input maxLength={120} value={form.landmark} onChange={e=>setForm({...form,landmark:e.target.value})}/></label>
        <button type="submit" disabled={busy}>{busy?'Sending…':'Request Udhari allowance'}</button>
      </form>}
  </section>;
}
