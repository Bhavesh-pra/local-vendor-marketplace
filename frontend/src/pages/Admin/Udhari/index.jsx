import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, UserPlus, BookOpen, CreditCard, RotateCcw, MessageCircle, Check, X } from 'lucide-react';
import { adminService } from '../../../services/adminService.js';
import { useToast } from '../../../hooks/useToast.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { extractErrorMessage } from '../../../utils/extractErrorMessage.js';
import './index.css';

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

import { useLanguage } from '../../../context/useLanguage.js';
export default function Udhari() {
  const {language} = useLanguage();
  useDocumentTitle('Udhari Ledger — Admin');
  const { showToast } = useToast();
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [customersError, setCustomersError] = useState('');
  const [accounts, setAccounts] = useState([]);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState('');
  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState('');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [customerSaving, setCustomerSaving] = useState(false);
  const [entrySaving, setEntrySaving] = useState(false);
  const [markPaidLoading, setMarkPaidLoading] = useState(false);
  const [reviewingRequestId, setReviewingRequestId] = useState(null);
  const [correctingEntryId, setCorrectingEntryId] = useState(null);
  const [customerForm, setCustomerForm] = useState({ customer_name: '', phone: '', village: '', due_cycle: 'month_end', user_id: '', udhari_enabled: false });
  const [entryForm, setEntryForm] = useState({ entry_type: 'debit', amount: '', entry_date: today(), due_date: '', note: '', reference: '' });
  const customersRequestRef = useRef(0);
  const detailRequestRef = useRef(0);

  const loadCustomers = useCallback(async () => {
    const requestId = ++customersRequestRef.current;
    setCustomersLoading(true);
    setCustomersError('');
    try {
      const result = await adminService.getUdhariCustomers(query);
      if (!Array.isArray(result)) throw new Error('The customer list response was invalid.');
      if (requestId === customersRequestRef.current) setCustomers(result.filter((item) => item && typeof item === 'object'));
    } catch (err) {
      if (requestId === customersRequestRef.current) setCustomersError(extractErrorMessage(err, 'Could not load ledger customers.'));
    } finally {
      if (requestId === customersRequestRef.current) setCustomersLoading(false);
    }
  }, [query]);
  const loadDetail = useCallback(async (id) => {
    const requestId = ++detailRequestRef.current;
    setDetailLoading(true);
    setDetailError('');
    setDetail(null);
    try {
      const result = await adminService.getUdhariCustomer(id);
      if (!result?.customer || !Array.isArray(result.entries) || !Array.isArray(result.audit) || !Array.isArray(result.orders)) {
        throw new Error('The customer ledger response was invalid. Refresh and try again.');
      }
      if (requestId === detailRequestRef.current) setDetail(result);
    } catch (err) {
      if (requestId === detailRequestRef.current) setDetailError(extractErrorMessage(err, 'Could not load this ledger.'));
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }, []);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsError('');
    try {
      const result = await adminService.getUdhariAccounts();
      if (!Array.isArray(result)) throw new Error('The customer account response was invalid.');
      setAccounts(result.filter((item) => item && typeof item === 'object'));
    }
    catch (err) { setAccountsError(extractErrorMessage(err, 'Could not load website customer accounts.')); }
    finally { setAccountsLoading(false); }
  }, []);

  useEffect(() => { loadCustomers(); }, [loadCustomers]);
  const loadRequests = useCallback(async () => {
    setRequestsLoading(true);
    setRequestsError('');
    try {
      const result = await adminService.getUdhariRequests();
      if (!Array.isArray(result)) throw new Error('The Udhari requests response was invalid.');
      setRequests(result.filter((item) => item && typeof item === 'object'));
    }
    catch (err) { setRequestsError(extractErrorMessage(err, 'Could not load Udhari requests.')); }
    finally { setRequestsLoading(false); }
  }, []);
  useEffect(() => { loadRequests(); }, [loadRequests]);
  useEffect(() => { loadAccounts(); }, [loadAccounts]);
  useEffect(() => { if (selected) loadDetail(selected); else setDetail(null); }, [selected, loadDetail]);

  const createCustomer = async (event) => {
    event.preventDefault();
    if (customerSaving) return;
    setCustomerSaving(true);
    try {
      const created = await adminService.createUdhariCustomer({ ...customerForm, user_id: customerForm.user_id || undefined });
      setShowCreate(false); setCustomerForm({ customer_name: '', phone: '', village: '', due_cycle: 'month_end', user_id: '', udhari_enabled: false });
      await loadCustomers(); setSelected(created.store_customer_id); showToast('success', 'Customer record created.');
    } catch (err) { showToast('error', extractErrorMessage(err, 'Could not create customer.')); }
    finally { setCustomerSaving(false); }
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    if (entrySaving) return;
    setEntrySaving(true);
    try {
      await adminService.addUdhariEntry(selected, entryForm);
      setEntryForm({ entry_type: 'debit', amount: '', entry_date: today(), due_date: '', note: '', reference: '' });
      await loadDetail(selected); await loadCustomers(); showToast('success', 'Ledger entry saved.');
    } catch (err) { showToast('error', extractErrorMessage(err, 'Could not save ledger entry.')); }
    finally { setEntrySaving(false); }
  };

  const changeCycle = async (cycle) => {
    try { await adminService.setUdhariDueCycle(selected, cycle); await loadDetail(selected); await loadCustomers(); }
    catch (err) { showToast('error', extractErrorMessage(err, 'Could not update due cycle.')); }
  };

  const correctEntry = async (entry) => {
    if (correctingEntryId !== null) return;
    const reason = window.prompt('Reason for reversing this entry?');
    if (!reason?.trim()) return;
    setCorrectingEntryId(entry.entry_id);
    try {
      await adminService.correctUdhariEntry(entry.entry_id, { reason, entry_date: today() });
      await loadDetail(selected); await loadCustomers(); showToast('success', 'Correction recorded in the audit trail.');
    } catch (err) { showToast('error', extractErrorMessage(err, 'Could not correct ledger entry.')); }
    finally { setCorrectingEntryId(null); }
  };

  const reviewRequest = async (request, status) => {
    if (reviewingRequestId !== null) return;
    setReviewingRequestId(request.request_id);
    try { await adminService.reviewUdhariRequest(request.request_id, status); await Promise.all([loadRequests(),loadCustomers()]); showToast('success',status==='approved'?'Udhari account enabled.':'Request declined.'); }
    catch(err) { showToast('error',extractErrorMessage(err,'Could not update request.')); }
    finally { setReviewingRequestId(null); }
  };
  const markPaid = async () => {
    if (markPaidLoading || entrySaving) return;
    const balance=Number(detail?.customer?.balance||0);
    if(balance<=0)return;
    setMarkPaidLoading(true);
    try { await adminService.addUdhariEntry(selected,{entry_type:'credit',amount:balance,entry_date:today(),note:'Repayment received in full'}); await loadDetail(selected); await loadCustomers(); showToast('success','Full payment recorded.'); }
    catch(err) { showToast('error',extractErrorMessage(err,'Could not record payment.')); }
    finally { setMarkPaidLoading(false); }
  };
  const remindOnWhatsApp = (customer) => {
    const rawPhone=String(customer.phone||'').replace(/\D/g,'').replace(/^0+/,'');
    const phone=rawPhone.length===10?`91${rawPhone}`:rawPhone;
    if(!phone){showToast('error','This customer has no phone number.');return;}
    const message=language !== 'mr' ? `Hello ${customer.customer_name}, your grocery balance is ${money(customer.balance)}. Please pay at the store. Thank you, HariOm Kirana Store` : `नमस्कार ${customer.customer_name}, तुमची किराणा उधारी ${money(customer.balance)} बाकी आहे. सोयीने दुकानात भरणा करा. धन्यवाद — HariOm Kirana Store`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`,'_blank','noopener,noreferrer');
  };
  const visibleCustomers = [...customers].filter((customer) => filter==='today' ? Number(customer.today_due_balance)>0 : filter==='overdue' ? Number(customer.overdue_7_balance)>0 : true)
    .sort((a,b)=>filter==='top'?Number(b.balance)-Number(a.balance):String(a.customer_name).localeCompare(String(b.customer_name)));

  return <section className="udhari-page">
    <header className="ap-header"><div><h1 className="ap-title">Udhari Ledger</h1><p className="ap-subtitle">Customer credit, repayments, and due reminders.</p></div>
      <button type="button" className="ap-btn ap-btn--primary" aria-expanded={showCreate} onClick={() => setShowCreate(!showCreate)}><UserPlus size={16}/> Add customer</button></header>

    {(requestsLoading || requestsError || requests.length > 0) && <section className="ap-card udhari-requests">
      <div className="udhari-section-heading"><div><h2>Udhari requests</h2><p>Review customer requests before enabling credit.</p></div><span>{requestsLoading ? 'Loading…' : requestsError ? '' : `${requests.length} waiting`}</span></div>
      {requestsLoading ? <p className="udhari-muted" role="status">Loading Udhari requests…</p> : requestsError ? <div role="alert"><p>{requestsError}</p><button type="button" className="ap-btn ap-btn--ghost" onClick={loadRequests}>Retry requests</button></div> : requests.map(request=><article className="udhari-request" key={request.request_id}><div><strong>{request.customer_name}</strong><span>{request.phone} · {request.village}{request.landmark?` · ${request.landmark}`:''}</span><small>{request.email} · Requested {new Date(request.created_at).toLocaleDateString('en-IN')}</small></div><div className="udhari-request__actions"><button type="button" className="ap-btn ap-btn--primary" disabled={reviewingRequestId !== null} onClick={()=>reviewRequest(request,'approved')}>{reviewingRequestId===request.request_id?'Working…':<><Check size={15}/> Approve</>}</button><button type="button" className="ap-btn ap-btn--ghost" disabled={reviewingRequestId !== null} onClick={()=>reviewRequest(request,'rejected')}><X size={15}/> Decline</button></div></article>)}
    </section>}

    {showCreate && <form className="ap-card udhari-form" onSubmit={createCustomer} aria-labelledby="udhari-create-title"><h2 id="udhari-create-title">New store customer</h2>
      <label className="udhari-field">Customer name *<input className="ap-input" autoComplete="name" maxLength={120} required value={customerForm.customer_name} onChange={e=>setCustomerForm({...customerForm,customer_name:e.target.value})}/></label>
      <label className="udhari-field">Phone *<input className="ap-input" type="tel" inputMode="tel" autoComplete="tel" maxLength={16} pattern="[+]?[0-9]{10,15}" title="Enter 10 to 15 digits, with an optional + country code." required value={customerForm.phone} onChange={e=>setCustomerForm({...customerForm,phone:e.target.value})}/></label>
      <label className="udhari-field">Village *<input className="ap-input" autoComplete="address-level2" maxLength={120} required value={customerForm.village} onChange={e=>setCustomerForm({...customerForm,village:e.target.value})}/></label>
      {accountsLoading && <p className="udhari-muted" role="status">Loading website customer accounts…</p>}
      {accountsError && <div role="alert"><p>{accountsError}</p><button type="button" className="ap-btn ap-btn--ghost" onClick={loadAccounts}>Retry accounts</button></div>}
      <label className="udhari-field">Website account <select className="ap-select" value={customerForm.user_id} onChange={e=>setCustomerForm({...customerForm,user_id:e.target.value})}><option value="">Offline record (not linked)</option>{accounts.map(a=><option key={a.user_id} value={a.user_id}>Link: {a.username} · {a.phone || a.email}</option>)}</select></label>
      {customerForm.user_id && <label className="udhari-field"><input type="checkbox" checked={customerForm.udhari_enabled} onChange={e=>setCustomerForm({...customerForm,udhari_enabled:e.target.checked})}/> Allow this account to order using Udhari</label>}
      <label className="udhari-field">Due cycle <select className="ap-select" value={customerForm.due_cycle} onChange={e=>setCustomerForm({...customerForm,due_cycle:e.target.value})}><option value="month_start">Month start</option><option value="month_end">Month end</option></select></label>
      <button type="submit" className="ap-btn ap-btn--primary" disabled={customerSaving}>{customerSaving ? 'Creating…' : 'Create record'}</button>
    </form>}

    <div className="udhari-layout"><aside className="ap-card udhari-list"><label className="udhari-search"><Search size={17}/><input className="ap-input" aria-label="Search Udhari customers" placeholder="Name, phone, village, bill or note" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <div className="udhari-filters" role="group" aria-label="Filter Udhari customers">{[['all','All'],['today','Today due'],['overdue','Overdue >7d'],['top','Top balance']].map(([key,label])=><button key={key} type="button" aria-pressed={filter===key} className={`udhari-filter ${filter===key?'is-active':''}`} onClick={()=>setFilter(key)}>{label}</button>)}</div>
      {customersLoading && <p className="udhari-muted" role="status">Loading Udhari customers…</p>}
      {!customersLoading && customersError && <div role="alert" className="udhari-load-error"><p>{customersError}</p><button className="ap-btn ap-btn--ghost" onClick={loadCustomers}>Retry customers</button></div>}
      {!customersLoading && !customersError && visibleCustomers.map(c=><button key={c.store_customer_id} className={`udhari-customer ${Number(selected)===Number(c.store_customer_id)?'is-selected':''}`} onClick={()=>setSelected(c.store_customer_id)}><strong>{c.customer_name}</strong><span>{c.phone} · {c.village}</span><b>{money(c.balance)}<small className="udhari-block">Overdue {money(c.overdue_balance)}</small></b></button>)}
      {!customersLoading && !customersError && !visibleCustomers.length && <p className="udhari-muted">No matching Udhari customer records.</p>}
    </aside>
    <main className="udhari-main">{detailLoading ? <div className="ap-card udhari-empty" role="status">Loading customer ledger…</div> : detailError ? <div className="ap-card udhari-empty" role="alert"><p>{detailError}</p><button className="ap-btn ap-btn--ghost" onClick={() => loadDetail(selected)}>Retry ledger</button></div> : detail ? <>
      <div className="ap-card udhari-profile"><div><h2>{detail.customer.customer_name}</h2><p>{detail.customer.phone} · {detail.customer.village}{detail.customer.account_name ? ` · Linked to ${detail.customer.account_name}` : ''}</p></div><strong>Outstanding {money(detail.customer.balance)}<small className="udhari-block">Due {money(detail.customer.due_balance)} · Overdue {money(detail.customer.overdue_balance)}</small></strong>
        {detail.customer.user_id && <button type="button" className="ap-btn ap-btn--primary" onClick={async()=>{try{await adminService.setUdhariAllowance(selected, !detail.customer.udhari_enabled);await loadDetail(selected);showToast('success','Udhari allowance updated.')}catch(err){showToast('error',extractErrorMessage(err,'Could not update allowance.'))}}}>{detail.customer.udhari_enabled ? 'Disable Udhari ordering' : 'Allow Udhari ordering'}</button>}
        <label>Due cycle <select className="ap-select" value={detail.customer.due_cycle} onChange={e=>changeCycle(e.target.value)}><option value="month_start">Month start</option><option value="month_end">Month end</option></select></label></div>
      <form className="ap-card udhari-form" onSubmit={saveEntry}><h2><BookOpen size={18}/> Record ledger entry</h2><div className="udhari-quick-actions"><button type="button" className="ap-btn ap-btn--primary" disabled={Number(detail.customer.balance)<=0||markPaidLoading||entrySaving} onClick={markPaid}>{markPaidLoading?'Recording…':<><Check size={15}/> Mark paid in full</>}</button><button type="button" className="ap-btn ap-btn--ghost" disabled={entrySaving||markPaidLoading} onClick={()=>setEntryForm({entry_type:'credit',amount:'',entry_date:today(),due_date:'',note:'Partial repayment',reference:''})}><CreditCard size={15}/> Add partial payment</button>{detail.customer.phone&&<button type="button" className="ap-btn ap-btn--ghost" onClick={()=>remindOnWhatsApp(detail.customer)}><MessageCircle size={15}/> WhatsApp reminder</button>}</div><label className="udhari-field">Entry type<select className="ap-select" name="entry_type" value={entryForm.entry_type} onChange={e=>setEntryForm({...entryForm,entry_type:e.target.value})}><option value="debit">Purchase (debit)</option><option value="credit">Repayment (credit)</option></select></label>
        <label className="udhari-field">Amount (₹) *<input className="ap-input" name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required value={entryForm.amount} onChange={e=>setEntryForm({...entryForm,amount:e.target.value})}/></label>
        <label className="udhari-field">Entry date *<input className="ap-input" name="entry_date" type="date" required value={entryForm.entry_date} onChange={e=>setEntryForm({...entryForm,entry_date:e.target.value})}/></label>
        {entryForm.entry_type==='debit' && <label className="udhari-field">Due date *<input className="ap-input" name="due_date" type="date" required min={entryForm.entry_date} value={entryForm.due_date} onChange={e=>setEntryForm({...entryForm,due_date:e.target.value})}/></label>}
        <label className="udhari-field">Short note *<input className="ap-input" name="note" maxLength={240} required value={entryForm.note} onChange={e=>setEntryForm({...entryForm,note:e.target.value})}/></label><label className="udhari-field">Bill / reference (optional)<input className="ap-input" name="reference" maxLength={120} value={entryForm.reference} onChange={e=>setEntryForm({...entryForm,reference:e.target.value})}/></label>
        <button type="submit" className="ap-btn ap-btn--primary" disabled={entrySaving||markPaidLoading}>{entrySaving?'Saving…':<><CreditCard size={15}/> Save entry</>}</button></form>
      <div className="ap-card"><h2>Ledger history</h2><div className="ap-table-wrap"><table className="ap-table"><thead><tr><th>Date / due</th><th>Type</th><th>Note / reference</th><th>By</th><th>Amount</th><th>Actions</th></tr></thead><tbody>{detail.entries.map(e=><tr key={e.entry_id}><td>{e.entry_date}{e.due_date&&<small className="udhari-block">Due {e.due_date}</small>}</td><td>{String(e.entry_type ?? 'entry').replace(/_/g,' ')}</td><td>{e.note}{e.reference&&<small className="udhari-block">{e.reference}</small>}</td><td>{e.entered_by}</td><td>{money(e.amount)}</td><td>{!e.reverses_entry_id&&!String(e.entry_type ?? '').startsWith('adjustment')&&<button type="button" className="ap-btn ap-btn--ghost" aria-label={`Record correction for ledger entry ${e.entry_id}`} title="Record correction" disabled={correctingEntryId!==null} onClick={()=>correctEntry(e)}>{correctingEntryId===e.entry_id?'Working…':<RotateCcw size={15}/>}</button>}</td></tr>)}</tbody></table></div></div>
      <div className="ap-card"><h2>Correction audit</h2>{detail.audit.length?detail.audit.map(a=><p key={a.audit_id}>{a.created_at} · {a.actor_name} · {a.reason}</p>):<p className="udhari-muted">No corrections recorded.</p>}</div>
      {detail.customer.user_id && <div className="ap-card"><h2>Website order history</h2>{detail.orders.length?<div className="ap-table-wrap"><table className="ap-table"><thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Total</th></tr></thead><tbody>{detail.orders.map(o=><tr key={o.order_id}><td>{o.order_number}</td><td>{o.placed_at}</td><td>{o.status}</td><td>{money(o.total_amount)}</td></tr>)}</tbody></table></div>:<p className="udhari-muted">No website orders yet.</p>}</div>}
    </> : <div className="ap-card udhari-empty">Choose a customer to view their ledger, or create a customer record.</div>}</main></div>
  </section>;
}
