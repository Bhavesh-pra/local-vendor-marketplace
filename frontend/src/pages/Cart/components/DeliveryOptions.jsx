import { MapPin, Store, Wallet } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './DeliveryOptions.css';

export function DeliveryOptions() {
  const { t } = useLanguage();

  return (
    <section className="cart-delivery-options" aria-labelledby="cart-delivery-options-title">
      <div className="cart-delivery-options__header">
        <div className="cart-delivery-options__title-area">
          <h3 id="cart-delivery-options-title" className="cart-delivery-options__title">{t('deliveryAndPickup')}</h3>
          <p className="cart-delivery-options__subtitle">{t('chooseAtCheckout')}</p>
        </div>
      </div>

      <div className="cart-delivery-options__grid">
        <div className="cart-delivery-card">
          <div className="cart-delivery-card__content">
            <div className="cart-delivery-card__icon-box"><MapPin size={20} aria-hidden="true" /></div>
            <div className="cart-delivery-card__details">
              <span className="cart-delivery-card__title">{t('localDelivery')}</span>
              <span className="cart-delivery-card__desc">{t('kasheleOnly')}</span>
            </div>
          </div>
        </div>
        <div className="cart-delivery-card">
          <div className="cart-delivery-card__content">
            <div className="cart-delivery-card__icon-box"><Store size={20} aria-hidden="true" /></div>
            <div className="cart-delivery-card__details">
              <span className="cart-delivery-card__title">{t('storePickup')}</span>
              <span className="cart-delivery-card__desc">{t('freePickup')}</span>
            </div>
          </div>
        </div>
      </div>
      <p className="cart-delivery-options__subtitle"><Wallet size={16} aria-hidden="true" /> {t('cashDeliveryPickup')}</p>
    </section>
  );
}
