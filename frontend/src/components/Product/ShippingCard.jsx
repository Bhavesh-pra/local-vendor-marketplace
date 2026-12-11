import { MapPin, Store, Wallet } from 'lucide-react';
import { useLanguage } from '../../context/useLanguage.js';
import './ShippingCard.css';

export default function ShippingCard() {
  const { t } = useLanguage();

  return (
    <section className="shipping-card-container" aria-labelledby="product-fulfillment-title">
      <h3 id="product-fulfillment-title">{t('deliveryAndPickup')}</h3>
      <div className="shipping-specs-grid">
        <div className="shipping-spec-item">
          <MapPin aria-hidden="true" size={18} />
          <span className="spec-label">{t('localDelivery')}</span>
          <span className="spec-val">{t('kasheleOnly')}</span>
        </div>
        <div className="shipping-spec-item">
          <Store aria-hidden="true" size={18} />
          <span className="spec-label">{t('storePickup')}</span>
          <span className="spec-val">{t('freePickup')}</span>
        </div>
        <div className="shipping-spec-item">
          <Wallet aria-hidden="true" size={18} />
          <span className="spec-val">{t('cashDeliveryPickup')}</span>
        </div>
      </div>
      <p className="shipping-policy-note">{t('deliveryDetails')}</p>
    </section>
  );
}
