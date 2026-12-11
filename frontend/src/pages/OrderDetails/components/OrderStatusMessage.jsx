import { Clock, RefreshCw, Truck, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './OrderStatusMessage.css';

const MESSAGE_CONFIG = {
  pending: {
    textKey: 'orderMessagePending',
    icon: Clock,
    className: "order-status-message--pending"
  },
  confirmed: {
    textKey: 'orderMessagePreparing',
    icon: RefreshCw,
    className: "order-status-message--processing"
  },
  packed: { textKey: 'orderMessagePacked', icon: RefreshCw, className: 'order-status-message--processing' },
  ready_for_pickup: { textKey: 'orderMessageReadyPickup', icon: CheckCircle2, className: 'order-status-message--delivered' },
  out_for_delivery: { textKey: 'orderMessageOutForDelivery', icon: Truck, className: 'order-status-message--shipped' },
  completed: { textKey: 'orderMessageCompleted', icon: CheckCircle2, className: 'order-status-message--delivered' },
  processing: {
    textKey: 'orderMessagePreparing',
    icon: RefreshCw,
    className: "order-status-message--processing"
  },
  shipped: {
    textKey: 'orderMessageShipped',
    icon: Truck,
    className: "order-status-message--shipped"
  },
  delivered: {
    textKey: 'orderMessageDelivered',
    icon: CheckCircle2,
    className: "order-status-message--delivered"
  },
  cancelled: {
    textKey: 'orderMessageCancelled',
    icon: XCircle,
    className: "order-status-message--cancelled"
  },
  returned: {
    textKey: 'orderMessageReturned',
    icon: RotateCcw,
    className: "order-status-message--returned"
  }
};

export default function OrderStatusMessage({ status }) {
  const { t } = useLanguage();
  const normalizedStatus = status?.toLowerCase() || 'pending';
  const config = MESSAGE_CONFIG[normalizedStatus] || MESSAGE_CONFIG.pending;
  const Icon = config.icon;

  return (
    <div className={`order-status-message ${config.className}`}>
      <Icon size={14} className="order-status-message__icon" />
      <span className="order-status-message__text">{t(config.textKey)}</span>
    </div>
  );
}
