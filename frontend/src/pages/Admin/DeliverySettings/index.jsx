import { useCallback, useEffect, useState } from 'react';
import { MapPin, Plus, Save, Truck, Tag, Clock } from 'lucide-react';
import { adminService } from '../../../services/adminService.js';
import { useToast } from '../../../hooks/useToast.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { Spinner } from '../../../components/ui/Spinner/index.jsx';
import './index.css';

export default function DeliverySettings() {
  useDocumentTitle('Delivery Setup — HariOm Admin');
  const { showToast } = useToast();
  const [data, setData] = useState({ areas: [], tiers: [], slots: [], base_delivery_fee: null, additional_km_rate: null, delivery_enabled: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [rate, setRate] = useState('');
  const [baseFee, setBaseFee] = useState('');
  const [areaForm, setAreaForm] = useState({ village_name: '', pincode: '', road_distance_km: '' });
  const [tierForm, setTierForm] = useState({ minimum_basket_amount: '', discount_amount: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await adminService.getDeliverySettings();
      if (!result || !Array.isArray(result.areas) || !Array.isArray(result.tiers) || !Array.isArray(result.slots)) {
        throw new Error('Delivery setup returned incomplete data.');
      }
      setData(result);
      setBaseFee(result.base_delivery_fee == null ? '' : String(result.base_delivery_fee));
      setRate(result.additional_km_rate == null ? '' : String(result.additional_km_rate));
    } catch (err) {
      const message = err.response?.data?.message || err.message || 'Could not load delivery setup.';
      setLoadError(message);
      showToast('error', message);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const saveRate = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await adminService.updateDeliveryRate(Number(rate));
      showToast('success', 'Additional-kilometre rate saved.');
      await load();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not save delivery rate.');
    } finally {
      setSaving(false);
    }
  };

  const saveBaseFee = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await adminService.updateDeliveryBaseFee(Number(baseFee));
      showToast('success', 'Base delivery fee saved.');
      await load();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not save base delivery fee.');
    } finally {
      setSaving(false);
    }
  };

  const addArea = async (event) => {
    event.preventDefault();
    try {
      await adminService.createDeliveryArea({ ...areaForm, road_distance_km: Number(areaForm.road_distance_km) });
      setAreaForm({ village_name: '', pincode: '', road_distance_km: '' });
      showToast('success', 'Delivery village added.');
      await load();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not add delivery village.');
    }
  };

  const setAreaActive = async (area) => {
    try {
      await adminService.updateDeliveryArea(area.delivery_area_id, { is_active: !area.is_active });
      await load();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not update delivery village.');
    }
  };

  const addTier = async (event) => {
    event.preventDefault();
    try {
      await adminService.createDeliveryDiscount({
        minimum_basket_amount: Number(tierForm.minimum_basket_amount),
        discount_amount: Number(tierForm.discount_amount),
      });
      setTierForm({ minimum_basket_amount: '', discount_amount: '' });
      showToast('success', 'Delivery discount added.');
      await load();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not add discount tier.');
    }
  };

  const toggleTier = async (tier) => {
    try {
      await adminService.updateDeliveryDiscount(tier.tier_id, { is_active: !tier.is_active });
      await load();
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not update discount tier.');
    }
  };

  return (
    <div className="delivery-settings-page">
      <header className="ap-header">
        <div>
          <h1 className="ap-title">Delivery Setup</h1>
          <p className="ap-subtitle">Manage delivery villages, road distances, fees, and basket discounts.</p>
        </div>
        <span className={`delivery-settings-status ${data.delivery_enabled ? 'is-ready' : ''}`}>
          {data.delivery_enabled ? 'Delivery ready' : 'Delivery setup incomplete'}
        </span>
      </header>

      {loading ? <div className="delivery-settings-loading" role="status"><Spinner size="lg" /><span>Loading delivery setup…</span></div> : loadError ? (
        <div className="ap-card ap-empty" role="alert">
          <p>Delivery settings could not be loaded. No changes can be made until the current settings are available.</p>
          <p>{loadError}</p>
          <button className="ap-btn ap-btn--primary" type="button" onClick={load}>Retry</button>
        </div>
      ) : (
        <div className="delivery-settings-grid">
          <section className="ap-card delivery-settings-card">
            <div className="settings-card__header"><Truck size={18} /><h2>Delivery rate</h2></div>
            <p className="delivery-settings-help">Delivery stays unavailable until the base fee, additional-kilometre rate, at least one village, and a discount tier are configured.</p>
            <form onSubmit={saveBaseFee} className="delivery-settings-inline-form">
              <label className="ap-field"><span className="ap-label">Base fee (first kilometre, ₹)</span>
                <input className="ap-input" type="number" min="0" max="100000" step="0.01" required value={baseFee} onChange={(event) => setBaseFee(event.target.value)} />
              </label>
              <button className="ap-btn ap-btn--primary" disabled={saving || baseFee === ''} type="submit">
                {saving ? <Spinner size="sm" /> : <Save size={16} />} Save base fee
              </button>
            </form>
            <form onSubmit={saveRate} className="delivery-settings-inline-form delivery-settings-rate-form">
              <label className="ap-field"><span className="ap-label">Rate per additional kilometre (₹)</span>
                <input className="ap-input" type="number" min="0" max="100000" step="0.01" required value={rate} onChange={(event) => setRate(event.target.value)} />
              </label>
              <button className="ap-btn ap-btn--primary" disabled={saving || rate === ''} type="submit">
                {saving ? <Spinner size="sm" /> : <Save size={16} />} Save rate
              </button>
            </form>
          </section>

          <section className="ap-card delivery-settings-card">
            <div className="settings-card__header"><Clock size={18} /><h2>Daily delivery runs</h2></div>
            <p className="delivery-settings-help">Times use Asia/Kolkata. Customers can place an order until 10 minutes before a run.</p>
            <ul className="delivery-run-list">
              {data.slots.map((slot) => <li key={slot.delivery_run_id}>{new Date(`2000-01-01T${slot.run_time}:00`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })}</li>)}
            </ul>
          </section>

          <section className="ap-card delivery-settings-card">
            <div className="settings-card__header"><MapPin size={18} /><h2>Delivery villages</h2></div>
            <form onSubmit={addArea} className="delivery-settings-form-row">
              <label className="ap-field"><span className="ap-label">Village/locality</span><input className="ap-input" required maxLength="100" value={areaForm.village_name} onChange={(e) => setAreaForm({ ...areaForm, village_name: e.target.value })} /></label>
              <label className="ap-field"><span className="ap-label">Pincode</span><input className="ap-input" required inputMode="numeric" pattern="[0-9]{6}" maxLength="6" value={areaForm.pincode} onChange={(e) => setAreaForm({ ...areaForm, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })} /></label>
              <label className="ap-field"><span className="ap-label">Road distance (km)</span><input className="ap-input" required type="number" min="0.01" max="300" step="0.01" value={areaForm.road_distance_km} onChange={(e) => setAreaForm({ ...areaForm, road_distance_km: e.target.value })} /></label>
              <button className="ap-btn ap-btn--primary" type="submit"><Plus size={16} /> Add village</button>
            </form>
            <div className="delivery-settings-table-wrap"><table className="delivery-settings-table"><thead><tr><th>Village</th><th>Pincode</th><th>Road distance</th><th>Status</th></tr></thead>
              <tbody>{data.areas.map((area) => <tr key={area.delivery_area_id}><td>{area.village_name}</td><td>{area.pincode}</td><td>{Number(area.road_distance_km).toFixed(2)} km</td><td><button className="delivery-settings-toggle" type="button" onClick={() => setAreaActive(area)}>{area.is_active ? 'Active · Disable' : 'Inactive · Enable'}</button></td></tr>)}
                {data.areas.length === 0 && <tr><td colSpan="4">No delivery villages configured.</td></tr>}</tbody></table></div>
          </section>

          <section className="ap-card delivery-settings-card">
            <div className="settings-card__header"><Tag size={18} /><h2>Delivery basket discounts</h2></div>
            <p className="delivery-settings-help">The highest basket threshold reached is applied. Discount reduces the delivery fee only.</p>
            <form onSubmit={addTier} className="delivery-settings-form-row">
              <label className="ap-field"><span className="ap-label">Minimum basket (₹)</span><input className="ap-input" required type="number" min="0" step="0.01" value={tierForm.minimum_basket_amount} onChange={(e) => setTierForm({ ...tierForm, minimum_basket_amount: e.target.value })} /></label>
              <label className="ap-field"><span className="ap-label">Delivery discount (₹)</span><input className="ap-input" required type="number" min="0" step="0.01" value={tierForm.discount_amount} onChange={(e) => setTierForm({ ...tierForm, discount_amount: e.target.value })} /></label>
              <button className="ap-btn ap-btn--primary" type="submit"><Plus size={16} /> Add tier</button>
            </form>
            <div className="delivery-settings-table-wrap"><table className="delivery-settings-table"><thead><tr><th>Minimum basket</th><th>Delivery discount</th><th>Status</th></tr></thead>
              <tbody>{data.tiers.map((tier) => <tr key={tier.tier_id}><td>₹{Number(tier.minimum_basket_amount).toFixed(2)}</td><td>₹{Number(tier.discount_amount).toFixed(2)}</td><td><button className="delivery-settings-toggle" type="button" onClick={() => toggleTier(tier)}>{tier.is_active ? 'Active · Disable' : 'Inactive · Enable'}</button></td></tr>)}
                {data.tiers.length === 0 && <tr><td colSpan="3">No delivery discounts configured.</td></tr>}</tbody></table></div>
          </section>
        </div>
      )}
    </div>
  );
}
