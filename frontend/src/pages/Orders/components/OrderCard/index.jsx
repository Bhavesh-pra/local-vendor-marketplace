import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import OrderStatusBadge from '../OrderStatusBadge.jsx';
import { ImageWithFallback } from '../../../../components/ui/ImageWithFallback/index.jsx';
import { formatCurrency, formatDate } from '../../../../utils/formatters.js';
import './index.css';
import { useLanguage } from '../../../../context/useLanguage.js';

export function OrderCard({ order }) {
  const { t, language } = useLanguage();
  const locale = language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
  const {
    order_id,
    status,
    created_at, // maps placed_at from backend
    total_amount,
    payment_method,
    item_count,
    first_product_name,
    first_product_image
  } = order;

  // 1. Format order ID
  const paddedOrderId = order.order_number || `SC-${String(order_id).padStart(6, '0')}`;

  // 2. Format payment method label.
  const getDisplayPaymentMethod = (method) => {
    if (!method) return t('cashPayment');
    const upper = method.toUpperCase();
    if (upper === 'COD' || upper === 'CASH') return t('cashPayment');
    if (upper === 'UPI') return 'UPI';
    return method;
  };

  // 4. Quantity display summary
  const getItemsCountText = () => {
    const totalItems = item_count || 1;
    if (totalItems <= 1) return first_product_name || `1 ${t('productLabel')}`;
    return `${first_product_name} ${t('moreItems').replace('{count}', totalItems - 1)}`;
  };

  return (
    <div className="order-list-card fade-in">
      <div className="order-list-card__header">
        <div className="order-list-card__header-info">
          <span className="order-list-card__id">{paddedOrderId}</span>
          <span className="order-list-card__date">{formatDate(created_at, locale)}</span>
        </div>
        <OrderStatusBadge status={status} />
      </div>

      <div className="order-list-card__body">
        <div className="order-list-card__thumb">
          <ImageWithFallback src={first_product_image} alt={first_product_name || t('productLabel')} />
        </div>
        <div className="order-list-card__details">
          <h4 className="order-list-card__item-title" title={first_product_name}>
            {getItemsCountText()}
          </h4>
          <div className="order-list-card__meta-info">
            <span className="order-list-card__price">{formatCurrency(total_amount)}</span>
            <span className="order-list-card__divider-dot">&bull;</span>
            <span className="order-list-card__payment">{order.payment_mode === 'udhari' ? t('orderCredit') : getDisplayPaymentMethod(payment_method)} · {t(order.payment_status || 'pending')}</span>
          </div>
          <span className="order-list-card__delivery">
            {t(order.fulfillment_method === 'pickup' ? 'storePickupLabel' : 'homeDelivery')}
          </span>
        </div>
      </div>

      <div className="order-list-card__footer">
        {status==='completed'&&<Link className="btn btn--primary" to={'/shopping?order='+order_id}>{language==='mr'?'पुन्हा खरेदी':language==='hi'?'फिर से खरीदें':'Buy again'}</Link>}
        <Link to={`/orders/${order_id}`} className="btn btn--primary order-list-card__btn-details">
          <span>{t('viewOrderDetails')}</span>
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
