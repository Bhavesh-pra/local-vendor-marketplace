import { useState, useEffect, useCallback } from 'react';
import { Save, Building, DollarSign, CreditCard } from 'lucide-react';
import { useToast } from '../../../hooks/useToast.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { Spinner } from '../../../components/ui/Spinner/index.jsx';
import { adminService } from '../../../services/adminService.js';
import { useStoreProfile } from '../../../context/useStoreProfile.js';
import { STORE } from '../../../config/store.js';
import './index.css';

const DEFAULT_SETTINGS = {
  codEnabled: true,
  onlinePaymentsEnabled: false,
  onlineGatewayConfigured: false,
};

export default function SettingsPage() {
  useDocumentTitle('Settings — Admin');
  const { showToast } = useToast();
  const { setProfile } = useStoreProfile();
  const [storeProfile, setStoreProfile] = useState(STORE);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState('');
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [lastSaved, setLastSaved] = useState('');

  const loadStoreProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileLoadError('');
    try {
      const profile = await adminService.getStoreProfile();
      if (!profile || typeof profile !== 'object' || typeof profile.storeName !== 'string' || typeof profile.address !== 'string') {
        throw new Error('Invalid store profile response.');
      }
      setStoreProfile(profile);
      setProfile((current) => ({ ...current, ...profile }));
      setProfileLoaded(true);
    } catch {
      setProfileLoaded(false);
      setProfileLoadError('Could not load the saved store profile. Retry before editing or saving it.');
    } finally {
      setProfileLoading(false);
    }
  }, [setProfile]);

  const loadCheckoutSettings = useCallback(async () => {
    setSettingsLoading(true);
    setSettingsLoaded(false);
    setSettingsError('');
    try {
      const saved = await adminService.getCheckoutSettings();
      if (!saved || typeof saved.codEnabled !== 'boolean' || typeof saved.onlinePaymentsEnabled !== 'boolean') {
        throw new Error('Invalid checkout settings response.');
      }
      setSettings({ ...DEFAULT_SETTINGS, ...saved });
      setSettingsLoaded(true);
    } catch (err) {
      setSettingsError(err.response?.data?.message || 'Could not load payment settings. Retry before changing or saving them.');
    } finally {
      setSettingsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStoreProfile();
    loadCheckoutSettings();
  }, [loadStoreProfile, loadCheckoutSettings]);

  const handleProfileChange = (event) => {
    setStoreProfile((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const handleSaveProfile = async () => {
    setProfileSaving(true);
    try {
      const result = await adminService.updateStoreProfile(storeProfile);
      setStoreProfile(result.profile);
      setProfile((current) => ({ ...current, ...result.profile }));
      showToast('success', 'Public store details saved.');
    } catch (err) {
      showToast('error', err.response?.data?.message || 'Could not save public store details.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSettingsError('');
    try {
      const saved = await adminService.updateCheckoutSettings({
        codEnabled: settings.codEnabled,
        onlinePaymentsEnabled: settings.onlinePaymentsEnabled,
      });
      setSettings({ ...DEFAULT_SETTINGS, ...saved });
      setLastSaved(new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }));
      showToast('success', 'Checkout payment settings saved.');
    } catch (err) {
      const message = err.response?.data?.message || 'Could not save checkout payment settings.';
      setSettingsError(message);
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-page">
      <header className="ap-header">
        <div>
          <h1 className="ap-title">Store Settings</h1>
          <p className="ap-subtitle">Configure store identity, parameters, and payment preferences</p>
        </div>
      </header>

      <form onSubmit={handleSave} className="settings-grid">
        {/* Left column: main configurations */}
        <div className="settings-column">
          {/* Public store identity and contact information */}
          <div className="ap-card settings-card">
            <div className="settings-card__header">
              <Building size={18} className="settings-card__icon" />
              <h3>Public Store Profile</h3>
            </div>
            {profileLoading && <p role="status">Loading saved store profile…</p>}
            {profileLoadError && (
              <div className="settings-load-error" role="alert">
                <p>{profileLoadError}</p>
                <button type="button" className="ap-btn ap-btn--ghost" onClick={loadStoreProfile}>Retry</button>
              </div>
            )}
            <div className="ap-field">
              <label className="ap-label" htmlFor="storeName">Store Name *</label>
              <input
                id="storeName"
                name="storeName"
                type="text"
                className="ap-input"
                required
                maxLength={100}
                value={storeProfile.storeName || ''}
                onChange={handleProfileChange}
              />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="storeAddress">Store Address *</label>
              <input
                id="storeAddress"
                name="address"
                type="text"
                className="ap-input"
                required
                maxLength={200}
                value={storeProfile.address || ''}
                onChange={handleProfileChange}
              />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="storePhone">Phone number</label>
              <input id="storePhone" name="phone" type="tel" className="ap-input" value={storeProfile.phone || ''} onChange={handleProfileChange} placeholder="+91..." />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="storeWhatsapp">WhatsApp number</label>
              <input id="storeWhatsapp" name="whatsapp" type="tel" className="ap-input" value={storeProfile.whatsapp || ''} onChange={handleProfileChange} placeholder="Country code and number, e.g. 919876543210" />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="storeHours">Store hours</label>
              <input id="storeHours" name="hours" type="text" className="ap-input" maxLength={120} value={storeProfile.hours || ''} onChange={handleProfileChange} placeholder="e.g. Every day, 8 am–10 pm" />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="storeInstagram">Instagram profile URL</label>
              <input id="storeInstagram" name="instagram" type="url" className="ap-input" value={storeProfile.instagram || ''} onChange={handleProfileChange} placeholder="https://www.instagram.com/..." />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="storeLinkedIn">LinkedIn profile URL</label>
              <input id="storeLinkedIn" name="linkedIn" type="url" className="ap-input" value={storeProfile.linkedIn || ''} onChange={handleProfileChange} placeholder="https://www.linkedin.com/..." />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="deliveryPolicy">Delivery area policy</label>
              <textarea id="deliveryPolicy" name="deliveryPolicy" className="ap-input" rows={3} maxLength={3000} value={storeProfile.deliveryPolicy || ''} onChange={handleProfileChange} placeholder="Explain which villages are served and how delivery works." />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="returnsPolicy">Returns and missing items</label>
              <textarea id="returnsPolicy" name="returnsPolicy" className="ap-input" rows={3} maxLength={3000} value={storeProfile.returnsPolicy || ''} onChange={handleProfileChange} placeholder="Enter the store's confirmed process for returns, damaged, or missing items." />
            </div>
            <div className="ap-field">
              <label className="ap-label" htmlFor="supportPolicy">Contact and support</label>
              <textarea id="supportPolicy" name="supportPolicy" className="ap-input" rows={3} maxLength={3000} value={storeProfile.supportPolicy || ''} onChange={handleProfileChange} placeholder="Add the best way and hours to contact the store." />
            </div>
            <button type="button" className="ap-btn ap-btn--primary" onClick={handleSaveProfile} disabled={profileLoading || !profileLoaded || profileSaving}>
              {profileSaving ? <Spinner size="sm" /> : <Save size={16} />} Save public profile
            </button>
          </div>

          {/* Card 2: Operations parameters */}
          <div className="ap-card settings-card">
            <div className="settings-card__header">
              <DollarSign size={18} className="settings-card__icon" />
              <h3>Parameters & Valuation</h3>
            </div>

            <p className="settings-card__desc">This storefront uses Indian Rupees (₹). Stock alerts are configured per product variant in Catalog.</p>
          </div>
        </div>

        {/* Right column: Payments */}
        <div className="settings-column">
          <div className="ap-card settings-card">
            <div className="settings-card__header">
              <CreditCard size={18} className="settings-card__icon" />
              <h3>Payment Preferences</h3>
            </div>
            <p className="settings-card__desc">
              Enable or disable default checkout payment modes.
            </p>

            <div className="settings-toggle-field">
              <div className="settings-toggle-info">
                <label className="settings-toggle-label" htmlFor="codEnabled">Cash on Delivery (COD)</label>
                <span className="settings-toggle-desc" id="codEnabledDescription">Accept cash when a delivery arrives or when the customer collects a pickup order.</span>
              </div>
              <span className="settings-switch">
                <input
                  id="codEnabled"
                  name="codEnabled"
                  type="checkbox"
                  aria-describedby="codEnabledDescription"
                  checked={settings.codEnabled}
                  onChange={(e) => setSettings((prev) => ({ ...prev, codEnabled: e.target.checked }))}
                  disabled={settingsLoading || !settingsLoaded || saving}
                />
                <span className="settings-slider"></span>
              </span>
            </div>

            <div className="settings-toggle-field" style={{ marginTop: '20px' }}>
              <div className="settings-toggle-info">
                <label className="settings-toggle-label" htmlFor="onlinePaymentsEnabled">Online payments (UPI / cards)</label>
                <span className="settings-toggle-desc" id="onlinePaymentsEnabledDescription">{settings.onlineGatewayConfigured ? 'Allow online payment at checkout.' : 'Unavailable until Razorpay credentials are configured on the server.'}</span>
              </div>
              <span className="settings-switch">
                <input
                  id="onlinePaymentsEnabled"
                  name="onlinePaymentsEnabled"
                  type="checkbox"
                  aria-describedby="onlinePaymentsEnabledDescription"
                  checked={settings.onlinePaymentsEnabled}
                  onChange={(e) => setSettings((prev) => ({ ...prev, onlinePaymentsEnabled: e.target.checked }))}
                  disabled={settingsLoading || !settingsLoaded || saving || !settings.onlineGatewayConfigured}
                />
                <span className="settings-slider"></span>
              </span>
            </div>
          </div>

          {/* Form Actions */}
          <div className="settings-actions">
            <button
              type="submit"
              className="ap-btn ap-btn--primary settings-save-btn"
              disabled={saving || settingsLoading || !settingsLoaded}
            >
              {saving ? (
                <>
                  <Spinner size="sm" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={16} style={{ marginRight: '8px' }} />
                  <span>Save Configuration</span>
                </>
              )}
            </button>
            {settingsLoading && <span className="settings-last-saved">Loading payment settings…</span>}
            {settingsError && (
              <div className="settings-load-error" role="alert">
                <p>{settingsError}</p>
                <button type="button" className="ap-btn ap-btn--ghost" onClick={loadCheckoutSettings}>Retry payment settings</button>
              </div>
            )}
            {lastSaved && (
              <span className="settings-last-saved" style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '8px', display: 'block', textAlign: 'right' }}>
                Last Saved: {lastSaved}
              </span>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
