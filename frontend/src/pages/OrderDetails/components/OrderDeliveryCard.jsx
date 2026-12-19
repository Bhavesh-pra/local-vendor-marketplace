import { Calendar, CheckCircle, XCircle } from 'lucide-react';
import './OrderDeliveryCard.css';
import { useLanguage } from '../../../context/useLanguage.js';

export default function OrderDeliveryCard({ status, placedAt, updatedAt, order }) {
  const { t, language } = useLanguage();
  const lowerStatus = status?.toLowerCase() || 'pending';

  const formatDateShort = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return '—';
      return date.toLocaleDateString(language === 'mr' ? 'mr-IN' : 'en-IN', { day: 'numeric', month: 'short' });
    } catch {
      return '—';
    }
  };

  if (lowerStatus === 'cancelled') {
    return (
      <div className="order-delivery-card order-delivery-card--cancelled">
        <div className="order-delivery-card__icon-wrap">
          <XCircle size={20} />
        </div>
        <div className="order-delivery-card__info">
          <span className="order-delivery-card__label">{t('orderStatusTitle')}</span>
          <h3 className="order-delivery-card__date">{t('orderStatusCancelled')}</h3>
        </div>
      </div>
    );
  }

  if (['completed', 'delivered'].includes(lowerStatus)) {
    const isPickup = order?.fulfillment_method === 'pickup';
    return (
      <div className="order-delivery-card order-delivery-card--delivered">
        <div className="order-delivery-card__icon-wrap">
          <CheckCircle size={20} />
        </div>
        <div className="order-delivery-card__info">
          <span className="order-delivery-card__label">{isPickup ? t('pickupCompleted') : t('deliveryConfirmed')}</span>
          <h3 className="order-delivery-card__date">
            {isPickup ? t('collectedOn') : t('completedOn')} {formatDateShort(order?.delivered_at || updatedAt || placedAt)}
          </h3>
        </div>
      </div>
    );
  }

  if (order?.fulfillment_method === 'pickup') {
    return (
      <div className="order-delivery-card">
        <div className="order-delivery-card__icon-wrap"><Calendar size={20} /></div>
        <div className="order-delivery-card__info">
          <span className="order-delivery-card__label">{t('fulfillment')}</span>
          <h3 className="order-delivery-card__date">{lowerStatus === 'ready_for_pickup' ? t('orderStatusReadyPickup') : t('storePickupLabel')}</h3>
        </div>
      </div>
    );
  }

  if (order?.delivery_run_date && order?.delivery_run_time) {
    return (
      <div className="order-delivery-card">
        <div className="order-delivery-card__icon-wrap"><Calendar size={20} /></div>
        <div className="order-delivery-card__info">
          <span className="order-delivery-card__label">{t('scheduledDelivery')}</span>
          <h3 className="order-delivery-card__date">{order.delivery_run_date} at {order.delivery_run_time.slice(0, 5)}</h3>
          {order.delivery_village && <span>{order.delivery_village}</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="order-delivery-card">
      <div className="order-delivery-card__icon-wrap">
        <Calendar size={20} />
      </div>
      <div className="order-delivery-card__info">
        <span className="order-delivery-card__label">{t('fulfillment')}</span>
        <h3 className="order-delivery-card__date">
          {t('deliveryTimingPending')}
        </h3>
      </div>
    </div>
  );
}
