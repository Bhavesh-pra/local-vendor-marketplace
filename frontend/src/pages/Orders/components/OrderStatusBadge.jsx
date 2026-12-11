import { 
  Clock, 
  CheckCircle, 
  RefreshCw, 
  Truck, 
  AlertTriangle,
  CheckCircle2,
  RotateCcw
} from 'lucide-react';
import './OrderStatusBadge.css';
import { useLanguage } from '../../../context/useLanguage.js';

const STATUS_CONFIG = {
  pending: {
    label: 'Pending',
    className: 'order-status-badge--pending',
    icon: Clock
  },
  confirmed: {
    label: 'Confirmed',
    className: 'order-status-badge--confirmed',
    icon: CheckCircle
  },
  packed: { label: 'Packed', className: 'order-status-badge--shipped', icon: CheckCircle },
  ready_for_pickup: { label: 'Ready for pickup', className: 'order-status-badge--shipped', icon: CheckCircle },
  out_for_delivery: { label: 'Out for delivery', className: 'order-status-badge--shipped', icon: Truck },
  completed: { label: 'Completed', className: 'order-status-badge--delivered', icon: CheckCircle2 },
  processing: {
    label: 'Processing',
    className: 'order-status-badge--processing',
    icon: RefreshCw
  },
  shipped: {
    label: 'Shipped',
    className: 'order-status-badge--shipped',
    icon: Truck
  },
  delivered: {
    label: 'Delivered',
    className: 'order-status-badge--delivered',
    icon: CheckCircle2
  },
  cancelled: {
    label: 'Cancelled',
    className: 'order-status-badge--cancelled',
    icon: AlertTriangle
  },
  returned: {
    label: 'Returned',
    className: 'order-status-badge--returned',
    icon: RotateCcw
  }
};

export default function OrderStatusBadge({ status }) {
  const { t } = useLanguage();
  const normalizedStatus = status?.toLowerCase() || 'pending';
  const config = STATUS_CONFIG[normalizedStatus] || {
    label: status || t('orderStatusPending'),
    className: 'order-status-badge--pending',
    icon: Clock
  };

  const statusMessages = {
    pending: 'orderStatusPending', confirmed: 'orderStatusConfirmed', packed: 'orderStatusPacked',
    ready_for_pickup: 'orderStatusReadyPickup', out_for_delivery: 'orderStatusOutDelivery',
    completed: 'orderStatusCompleted', processing: 'orderStatusProcessing', shipped: 'orderStatusShipped',
    delivered: 'orderStatusDelivered', cancelled: 'orderStatusCancelled', returned: 'orderStatusReturned',
  };
  const Icon = config.icon;

  return (
    <span className={`order-status-badge ${config.className}`}>
      <Icon size={12} className="order-status-badge__icon" />
      <span className="order-status-badge__label">{statusMessages[normalizedStatus] ? t(statusMessages[normalizedStatus]) : config.label}</span>
    </span>
  );
}
