import { ShoppingBag, CheckCircle2, Box, Truck, XCircle, RotateCcw, Activity } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './OrderActivityCard.css';

const ICON_MAP = {
  placed: ShoppingBag,
  confirmed: CheckCircle2,
  packed: Box,
  ready_for_pickup: CheckCircle2,
  out_for_delivery: Truck,
  completed: CheckCircle2,
  processing: Box,
  shipped: Truck,
  delivered: CheckCircle2,
  cancelled: XCircle,
  returned: RotateCcw
};

const EVENT_MESSAGE_KEYS = {
  cash_collected: 'cashReceived',
  placed: 'orderMessagePending',
  confirmed: 'orderMessagePreparing',
  processing: 'orderMessagePreparing',
  packed: 'orderMessagePacked',
  ready_for_pickup: 'orderMessageReadyPickup',
  out_for_delivery: 'orderMessageOutForDelivery',
  shipped: 'orderMessageShipped',
  completed: 'orderMessageCompleted',
  delivered: 'orderMessageDelivered',
  cancelled: 'orderMessageCancelled',
  returned: 'orderMessageReturned'
};

export default function OrderActivityCard({ events, error = false, onRetry }) {
  const { t, language } = useLanguage();
  const formatEventTime = (dateStr) => {
    if (!dateStr) return '—';
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return String(dateStr);
      
      const optionsDate = { month: 'short', day: 'numeric' };
      const optionsTime = { hour: 'numeric', minute: '2-digit', hour12: true };
      const locale = language === 'mr' ? 'mr-IN' : 'en-IN';
      const datePart = date.toLocaleDateString(locale, optionsDate);
      const timePart = date.toLocaleTimeString(locale, optionsTime);
      return `${datePart}, ${timePart}`;
    } catch {
      return String(dateStr);
    }
  };

  const hasEvents = events && events.length > 0;

  return (
    <div className="order-activity-card">
      <div className="order-activity-card__title">
        <Activity size={16} />
        <span>{t('orderActivity')}</span>
      </div>

      <div className="order-activity-card__content">
        {error ? (
          <div className="order-activity-card__empty" role="alert">
            <p>{t('orderActivityLoadError')}</p>
            <button type="button" className="order-activity-card__retry" onClick={onRetry}>{t('retryLoad')}</button>
          </div>
        ) : !hasEvents ? (
          <p className="order-activity-card__empty">{t('noOrderUpdates')}</p>
        ) : (
          <div className="order-activity-card__timeline">
            {events.map((event, idx) => {
              const statusKey = event.event_type || event.status?.toLowerCase() || 'placed';
              const IconComponent = ICON_MAP[statusKey] || ShoppingBag;

              return (
                <div key={idx} className="order-activity-card__event">
                  {/* Left Column: Icon and connector line */}
                  <div className="order-activity-card__event-indicator">
                    <div className={`order-activity-card__event-icon-wrap order-activity-card__event-icon-wrap--${statusKey}`}>
                      <IconComponent size={12} />
                    </div>
                    {idx < events.length - 1 && (
                      <div className="order-activity-card__event-connector"></div>
                    )}
                  </div>

                  {/* Right Column: Time and message details */}
                  <div className="order-activity-card__event-details">
                    <span className="order-activity-card__event-time">
                      {formatEventTime(event.created_at)}
                    </span>
                    <p className="order-activity-card__event-msg">
                      {EVENT_MESSAGE_KEYS[statusKey] ? t(EVENT_MESSAGE_KEYS[statusKey]) : event.message}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
