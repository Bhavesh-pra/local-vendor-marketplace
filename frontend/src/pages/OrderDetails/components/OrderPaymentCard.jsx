import { CreditCard, FileText } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './OrderPaymentCard.css';

export default function OrderPaymentCard({ order }) {
  const { t } = useLanguage();
  const {
    payment_method,
    payment_status,
    notes // only render notes section if notes exist
  } = order;

  // Normalizing Payment Method label
  const getDisplayPaymentMethod = (method) => {
    if (order.payment_mode === 'udhari') return t('orderCredit');
    if (!method) return order.fulfillment_method === 'pickup' ? t('cashAtPickup') : t('cashOnDelivery');
    const upper = method.toUpperCase();
    if (upper === 'COD' || upper === 'CASH') {
      return order.fulfillment_method === 'pickup' ? t('cashAtPickup') : t('cashOnDelivery');
    }
    if (upper === 'UPI') {
      return 'UPI';
    }
    if (upper === 'CARD') return t('paymentCard');
    return method;
  };

  const getDisplayPaymentStatus = (status) => {
    const upper = status?.toUpperCase() || 'PENDING';
    if (upper === 'PAID') return t('paid');
    if (upper === 'FAILED') return t('failed');
    return t(status?.toLowerCase() || 'pending');
  };

  const normalizedStatus = payment_status?.toLowerCase() || 'pending';

  return (
    <div className="order-payment-card">
      <div className="order-payment-card__section">
        <div className="order-payment-card__title">
          <CreditCard size={16} />
          <span>{t('paymentDetails')}</span>
        </div>
        <div className="order-payment-card__content">
          <div className="order-payment-card__row">
            <span className="order-payment-card__label">{t('paymentMethod')}</span>
            <span className="order-payment-card__value">{getDisplayPaymentMethod(payment_method)}</span>
          </div>
          <div className="order-payment-card__row">
            <span className="order-payment-card__label">{t('paymentStatus')}</span>
            <span className={`payment-status-tag payment-status-tag--${normalizedStatus}`}>
              {getDisplayPaymentStatus(payment_status)}
            </span>
          </div>
        </div>
      </div>

      {notes && notes.trim() && (
        <div className="order-payment-card__section order-payment-card__section--notes">
          <div className="order-payment-card__title">
            <FileText size={16} />
          <span>{t('orderNotes')}</span>
          </div>
          <div className="order-payment-card__notes-content">
            <p className="order-payment-card__notes-text">"{notes.trim()}"</p>
          </div>
        </div>
      )}
    </div>
  );
}
