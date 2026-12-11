import { useCallback, useEffect, useState } from 'react';
import { Landmark, Smartphone, CreditCard } from 'lucide-react';
import './CheckoutPaymentSelector.css';

import { getPaymentConfig } from '../../../services/paymentService.js';
import { useLanguage } from '../../../context/useLanguage.js';

export function CheckoutPaymentSelector({ selectedMethod, onChange, onAvailabilityChange, fulfillmentMethod = 'delivery' }) {
  const { t } = useLanguage();
  const [availableMethods, setAvailableMethods] = useState([]);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [configError, setConfigError] = useState(false);

  const loadPaymentConfig = useCallback(async () => {
    setConfigLoaded(false);
    setConfigError(false);
    try {
      const config = await getPaymentConfig();
      if (!Array.isArray(config?.available_methods)) throw new Error('Payment methods response was invalid.');
      setAvailableMethods(config.available_methods);
    } catch {
      setConfigError(true);
    } finally {
      setConfigLoaded(true);
    }
  }, []);

  useEffect(() => { loadPaymentConfig(); }, [loadPaymentConfig]);

  useEffect(() => {
    if (availableMethods.length > 0 && !availableMethods.includes(selectedMethod)) {
      onChange(availableMethods[0]);
    }
  }, [availableMethods, selectedMethod, onChange]);

  useEffect(() => {
    const status = configError ? 'error' : !configLoaded ? 'loading' : availableMethods.length > 0 ? 'ready' : 'empty';
    onAvailabilityChange?.(status === 'ready', status);
  }, [availableMethods, configLoaded, configError, onAvailabilityChange]);

  const options = [
    {
      id: 'COD',
      label: fulfillmentMethod === 'pickup' ? t('cashAtPickup') : t('cashOnDelivery'),
      description: fulfillmentMethod === 'pickup' ? t('payWhenCollect') : t('payWhenDelivered'),
      icon: Landmark,
      enabled: availableMethods.includes('COD')
    },
    {
      id: 'UPI',
      label: 'UPI',
      description: t('paymentOnlineUnavailable'),
      icon: Smartphone,
      enabled: availableMethods.includes('UPI')
    },
    {
      id: 'CARD',
      label: 'Card',
      description: t('paymentOnlineUnavailable'),
      icon: CreditCard,
      enabled: availableMethods.includes('CARD')
    }
  ];

  return (
    <div className="checkout-payment-selector">
      <div className="checkout-payment-selector__header">
        <h4 id="checkout-payment-title" className="checkout-payment-selector__title">{t('paymentMethod')}</h4>
      </div>

      {configLoaded && !configError && <div className="checkout-payment-selector__grid" role="radiogroup" aria-labelledby="checkout-payment-title">
        {options.filter((opt) => opt.enabled).map((opt) => {
          const Icon = opt.icon;
          const isSelected = opt.id === selectedMethod;
          return (
            <button
              type="button"
              key={opt.id}
              className={`checkout-payment-selector__tile ${isSelected ? 'checkout-payment-selector__tile--selected' : ''}`}
              onClick={() => onChange(opt.id)}
              role="radio"
              aria-checked={isSelected}
            >
              <div className="checkout-payment-selector__icon-wrap">
                <Icon size={20} className="checkout-payment-selector__icon" />
              </div>
              <div className="checkout-payment-selector__info">
                <div className="checkout-payment-selector__row">
                  <span className="checkout-payment-selector__label">{opt.label}</span>
                  {opt.badge && (
                    <span className="checkout-payment-selector__badge">{opt.badge}</span>
                  )}
                </div>
                <span className="checkout-payment-selector__desc">{opt.description}</span>
              </div>
              {opt.enabled && (
                <div className="checkout-payment-selector__radio">
                  <div className={`checkout-payment-selector__radio-inner ${isSelected ? 'checkout-payment-selector__radio-inner--active' : ''}`} />
                </div>
              )}
            </button>
          );
        })}
      </div>}
      {!configLoaded && <p role="status" className="checkout-payment-selector__desc">{t('loadingPaymentOptions')}</p>}
      {configError && (
        <div className="checkout-payment-selector__error" role="alert">
          <span>{t('paymentConfigLoadError')}</span>
          <button type="button" onClick={loadPaymentConfig}>{t('tryAgain')}</button>
        </div>
      )}
      {configLoaded && !configError && availableMethods.length === 0 && <p role="alert" className="checkout-payment-selector__desc">{t('noPaymentMethods')}</p>}
    </div>
  );
}
export default CheckoutPaymentSelector;
