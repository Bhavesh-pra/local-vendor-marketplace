import { DollarSign } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import { formatCurrency } from '../../../utils/formatters.js';
import './OrderSummaryCard.css';

export default function OrderSummaryCard({ order }) {
  const { t } = useLanguage();
  const {
    subtotal_amount,
    shipping_amount,
    total_amount
  } = order;

  return (
    <div className="order-details-summary-card">
      <div className="order-details-summary-card__title">
        <DollarSign size={16} />
        <span>{t('priceSummary')}</span>
      </div>

      <div className="order-details-summary-card__content">
        <div className="order-details-summary-card__row">
          <span className="order-details-summary-card__label">{t('itemsTotal')}</span>
          <span className="order-details-summary-card__val">{formatCurrency(Number(subtotal_amount) || 0)}</span>
        </div>
        
        <div className="order-details-summary-card__row">
          <span className="order-details-summary-card__label">{order.fulfillment_method === 'pickup' ? t('storePickupLabel') : t('deliveryFee')}</span>
          <span className="order-details-summary-card__val">
            {Number(shipping_amount) === 0 ? (
              <span className="shipping-free-label">{t('freeLabel')}</span>
            ) : (
              formatCurrency(shipping_amount)
            )}
          </span>
        </div>

        {order.fulfillment_method === 'delivery' && Number(order.delivery_fee_before_discount) > Number(order.shipping_amount) && (
          <div className="order-details-summary-card__row">
          <span className="order-details-summary-card__label">{t('basketDeliveryDiscount')}</span>
            <span className="order-details-summary-card__val">−{formatCurrency(Number(order.delivery_fee_before_discount) - Number(order.shipping_amount))}</span>
          </div>
        )}

        {Number(order.discount_amount) > 0 && (
          <div className="order-details-summary-card__row">
            <span>{t('orderDiscount')} {order.coupon_code_snapshot}</span>
            <span>−{formatCurrency(Number(order.discount_amount))}</span>
          </div>
        )}
        {Number(order.tax_amount) > 0 && (
          <div className="order-details-summary-card__row">
            <span>{t('orderTax')}</span>
            <span>{formatCurrency(Number(order.tax_amount))}</span>
          </div>
        )}
        <hr className="order-details-summary-card__divider" />

        <div className="order-details-summary-card__row order-details-summary-card__row--total">
          <span className="order-details-summary-card__label--total">{t('grandTotal')}</span>
          <span className="order-details-summary-card__val--total">{formatCurrency(Number(total_amount) || 0)}</span>
        </div>
      </div>
    </div>
  );
}
