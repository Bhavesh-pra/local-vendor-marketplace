import { User, MapPin, NotebookPen, Store, Truck } from 'lucide-react';
import { InputField } from '../../../components/ui/InputField/index.jsx';
import { useLanguage } from '../../../context/useLanguage.js';
import './CheckoutCustomerForm.css';

export function CheckoutCustomerForm({
  formData, errors, onChange, submitting,
  deliveryOptions = { delivery_enabled: false, areas: [], runs: [] },
}) {
  const { t,language } = useLanguage();
  const areas = deliveryOptions.areas || [];
  const runs = deliveryOptions.runs || [];
  const availableRuns = runs.filter((run) => run.available);

  const handlePhoneChange = (event) => onChange({ target: { id: 'phone', value: event.target.value.replace(/\D/g, '').slice(0, 10) } });
  const handleAreaChange = (event) => {
    const area = areas.find((item) => String(item.delivery_area_id) === event.target.value);
    onChange({ target: { id: 'delivery_area_id', value: event.target.value } });
    onChange({ target: { id: 'delivery_pincode', value: area?.pincode || '' } });
  };
  const handleRunChange = (event) => {
    const run = availableRuns.find((item) => `${item.delivery_run_id}|${item.date}` === event.target.value);
    onChange({ target: { id: 'delivery_run_id', value: run?.delivery_run_id || '' } });
    onChange({ target: { id: 'delivery_run_date', value: run?.date || '' } });
  };

  return (
    <div className="checkout-customer-form">
      <fieldset className="checkout-customer-form__section" disabled={submitting}>
        <legend className="sr-only">{t('customerInformation')}</legend>
        <div className="checkout-customer-form__section-header checkout-customer-form__section-title" aria-hidden="true"><User size={18} /><span>{t('customerInformation')}</span></div>
        <div className="checkout-customer-form__row">
          <InputField id="name" label={t('fullName')} autoComplete="name" value={formData.name} onChange={onChange} error={errors.name} required />
          <InputField id="phone" label={t('mobileNumber')} type="tel" autoComplete="tel" value={formData.phone} onChange={handlePhoneChange} error={errors.phone} required />
        </div>
        <InputField id="email" label={t('emailOptional')} type="email" autoComplete="email" value={formData.email} onChange={onChange} error={errors.email} />
      </fieldset>

      <fieldset className="checkout-customer-form__section" disabled={submitting}>
        <legend className="sr-only">{t('fulfillmentChoice')}</legend>
        <div className="checkout-customer-form__section-header checkout-customer-form__section-title" aria-hidden="true"><Store size={18} /><span>{t('fulfillmentChoice')}</span></div>
        <div className="checkout-fulfillment-options" role="radiogroup" aria-label={t('fulfillmentChoice')}>
          <button type="button" role="radio" aria-checked={formData.fulfillment_method === 'delivery'} disabled={!deliveryOptions.delivery_enabled}
            className={`checkout-fulfillment-option ${formData.fulfillment_method === 'delivery' ? 'is-selected' : ''}`}
            onClick={() => onChange({ target: { id: 'fulfillment_method', value: 'delivery' } })}>
            <Truck size={18} /><span><strong>{t('homeDelivery')}</strong><small>{deliveryOptions.delivery_enabled ? t('chooseVillageAndRun') : t('deliverySetupUnavailable')}</small></span>
          </button>
          <button type="button" role="radio" aria-checked={formData.fulfillment_method === 'pickup'}
            className={`checkout-fulfillment-option ${formData.fulfillment_method === 'pickup' ? 'is-selected' : ''}`}
            onClick={() => onChange({ target: { id: 'fulfillment_method', value: 'pickup' } })}>
            <Store size={18} /><span><strong>{t('storePickupLabel')}</strong><small>{t('freeStorePickup')}</small></span>
          </button>
        </div>
      </fieldset>

      {formData.fulfillment_method === 'delivery' && (
        <fieldset className="checkout-customer-form__section" disabled={submitting || !deliveryOptions.delivery_enabled}>
          <legend className="sr-only">{t('deliveryAddress')}</legend>
          <div className="checkout-customer-form__section-header checkout-customer-form__section-title" aria-hidden="true"><MapPin size={18} /><span>{t('deliveryAddress')}</span></div>
          <div className="checkout-customer-form__row">
            <InputField id="addressLine1" label={t('houseStreetAddress')} autoComplete="shipping address-line1" value={formData.addressLine1} onChange={onChange} error={errors.addressLine1} required />
            <InputField id="delivery_area_id" label={t('villageLocality')} as="select" value={formData.delivery_area_id} onChange={handleAreaChange} error={errors.delivery_area_id} required>
              <option value="">{t('selectVillage')}</option>
              {areas.map((area) => <option key={area.delivery_area_id} value={area.delivery_area_id}>{area.village_name}{Number(area.minimum)>0?' · '+(language==='hi'?'न्यूनतम':language==='mr'?'किमान':'Minimum')+' ₹'+area.minimum:''}{area.fixed_fee != null && ` · ₹${Number(area.fixed_fee)}`}{area.free_above != null && ` · ${t('freeDeliveryFrom')} ₹${Number(area.free_above)}`}</option>)}
            </InputField>
          </div>
          <InputField id="delivery_landmark" label={t('landmarkOptional')} autoComplete="off" value={formData.delivery_landmark} onChange={onChange} className="checkout-customer-form__field-full" />
          <InputField id="delivery_run" label={t('deliveryRun')} as="select" value={formData.delivery_run_id && formData.delivery_run_date ? `${formData.delivery_run_id}|${formData.delivery_run_date}` : ''} onChange={handleRunChange} error={errors.delivery_run_id} required>
            <option value="">{t('selectDeliveryRun')}</option>
            {availableRuns.map((run) => <option key={`${run.delivery_run_id}|${run.date}`} value={`${run.delivery_run_id}|${run.date}`}>
              {run.date} · {run.time.slice(0, 5)} · {t('orderCutoffNotice')}
            </option>)}
          </InputField>
          <p className="checkout-fulfillment-note">{t('deliveryRunChangeNotice')}</p>
        </fieldset>
      )}

      <fieldset className="checkout-customer-form__section" disabled={submitting}>
        <legend className="sr-only">{t('orderNotesOptional')}</legend>
        <div className="checkout-customer-form__section-header checkout-customer-form__section-title" aria-hidden="true"><NotebookPen size={18} /><span>{t('orderNotesOptional')}</span></div>
        <InputField id="notes" label={t('additionalInstructions')} as="textarea" rows="3" value={formData.notes} onChange={onChange} className="checkout-customer-form__field-full" />
      </fieldset>
    </div>
  );
}
export default CheckoutCustomerForm;
