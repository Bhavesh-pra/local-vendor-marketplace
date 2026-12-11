import { Calendar, Truck, Store } from 'lucide-react';
import { formatCurrency } from '../../../utils/formatters.js';
import './CheckoutDeliveryCard.css';
import { useLanguage } from '../../../context/useLanguage.js';

export function CheckoutDeliveryCard({ summary, fulfillmentMethod }) {
  const { t } = useLanguage();
  if (fulfillmentMethod === 'pickup') {
    return (
      <div className="checkout-delivery-card">
        <div className="checkout-delivery-card__header"><Store size={18} /><h4 className="checkout-delivery-card__title">{t('storePickupLabel')}</h4></div>
        <p className="checkout-delivery-card__delivery-subtext">{t('pickupSummary')}</p>
      </div>
    );
  }

  return (
    <div className="checkout-delivery-card">
      <div className="checkout-delivery-card__header"><Truck size={18} /><h4 className="checkout-delivery-card__title">{t('deliveryEstimate')}</h4></div>
      {summary?.delivery_distance_km != null ? (
        <div className="checkout-delivery-card__body">
          <div className="checkout-delivery-card__row"><Calendar size={16} /><div>
            <span className="checkout-delivery-card__label">{t('roadDistance')}</span>
            <span className="checkout-delivery-card__value">{t('deliveryDistance').replace('{village}', summary.delivery_village || '').replace('{distance}', Number(summary.delivery_distance_km).toFixed(2))}</span>
          </div></div>
          <div className="checkout-delivery-card__row"><div>
            <span className="checkout-delivery-card__label">{t('deliveryEstimate')}</span>
            <span className="checkout-delivery-card__value">{t('deliveryBaseFee')}: {formatCurrency(summary.delivery_base_fee)} + {summary.delivery_extra_km} × {formatCurrency(summary.delivery_extra_km_rate)} ({formatCurrency(summary.delivery_extra_fee)})</span>
            <span className="checkout-delivery-card__value">{t('basketDeliveryDiscount')}: −{formatCurrency(summary.delivery_discount_amount)}</span>
            <span className="checkout-delivery-card__value"><strong>{t('deliveryFeeAfterDiscount')}: {formatCurrency(summary.shipping_fee)}</strong></span>
          </div></div>
          {summary.delivery_run_time && <p className="checkout-delivery-card__delivery-subtext">{summary.delivery_run_date} · {summary.delivery_run_time.slice(0, 5)} · {t('orderCutoffNotice')}</p>}
        </div>
      ) : <p className="checkout-delivery-card__delivery-subtext">{t('chooseVillageForFee')}</p>}
    </div>
  );
}
export default CheckoutDeliveryCard;
