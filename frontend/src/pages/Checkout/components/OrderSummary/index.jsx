import { Lock } from 'lucide-react';
import { formatCurrency } from '../../../../utils/formatters.js';
import { ImageWithFallback } from '../../../../components/ui/ImageWithFallback/index.jsx';
import { CheckoutTrustBar } from '../CheckoutTrustBar.jsx';
import { Button } from '../../../../components/ui/Button/index.jsx';
import './index.css';
import { useLanguage } from '../../../../context/useLanguage.js';

/**
 * OrderSummary — read-only display of products being ordered, subtotal, savings, shipping, and total.
 *
 * @param {object[]} items            Merged list of cart items
 * @param {object}   summary          Backend computed order summary object
 * @param {boolean}  submitting       Whether the place order request is in-flight
 * @param {boolean}  isValid          Whether all required checkout form fields are valid
 * @param {object|null} appliedCoupon Applied coupon details
 */
export function OrderSummary({ items, summary, submitting, isValid, appliedCoupon }) {
  const { t } = useLanguage();
  const mrpSubtotal = summary.original_price;
  const sellingSubtotal = summary.subtotal;
  const totalSavings = summary.discount_amount;
  const shipping = summary.shipping_fee;
  const unDiscountedDeliveryFee = summary.delivery_fee_before_discount ?? shipping;
  const discountAmount = summary.coupon_savings;
  const total = summary.final_total;

  let buttonText = t('placeOrder');
  if (submitting) {
    buttonText = t('processingOrder');
  } else if (!isValid) {
    buttonText = t('completeRequiredFields');
  }

  return (
    <div className="order-summary">
      <h2 className="order-summary__title">{t('yourOrder')}</h2>

      {/* Items list */}
      <ul className="order-summary__list">
        {items.map((item) => {
          const itemTotal = item.quantity * item.unit_price;
          const hasVariants = item.size || (item.color && item.color !== 'Default' && item.color !== 'none');
          
          return (
            <li key={item.cart_item_id || item.product_id} className="order-summary__item">
              <div className="order-summary__item-left">
                <div className="order-summary__item-thumbnail">
                  <ImageWithFallback
                    src={item.image_url}
                    alt={item.product_name}
                    className="order-summary__item-img"
                  />
                </div>
                <div className="order-summary__item-info">
                  <span className="order-summary__item-name" title={item.product_name}>
                    {item.product_name}
                  </span>
                  <div className="order-summary__item-meta">
                    <span className="order-summary__item-qty">{t('quantityLabel').replace('{count}', item.quantity)}</span>
                    {hasVariants && (
                      <span className="order-summary__item-variants">
                        ({[item.size, item.color].filter(Boolean).join(' / ')})
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <span className="order-summary__item-price">{formatCurrency(itemTotal)}</span>
            </li>
          );
        })}
      </ul>

      {/* Pricing breakdown */}
      <div className="order-summary__breakdown">
        {/* Items Total (MRP) */}
        <div className="order-summary__row">
          <span className="order-summary__label">{t('originalPrice')}</span>
          <span className="order-summary__value">{formatCurrency(mrpSubtotal)}</span>
        </div>

        {/* Product Discount (Retail markdown) */}
        {totalSavings > 0 && (
          <div className="order-summary__row order-summary__row--savings">
            <span className="order-summary__label">{t('productDiscount')}</span>
            <span className="order-summary__value order-summary__value--savings">
              -{formatCurrency(totalSavings)}
            </span>
          </div>
        )}

        {/* Subtotal */}
        <div className="order-summary__row">
          <span className="order-summary__label">{t('subtotalLabel')}</span>
          <span className="order-summary__value">{formatCurrency(sellingSubtotal)}</span>
        </div>

        {summary.delivery_distance_km != null && (
          <div className="order-summary__row">
            <span className="order-summary__label">{t('roadDistance')}</span>
            <span className="order-summary__value">{Number(summary.delivery_distance_km).toFixed(2)} km</span>
          </div>
        )}

        {/* Delivery or pickup */}
        <div className="order-summary__row">
          <span className="order-summary__label">{summary.fulfillment_method === 'pickup' ? t('storePickupLabel') : t('deliveryFeeBeforeDiscount')}</span>
          <span className="order-summary__value">
            {(summary.fulfillment_method === 'pickup' ? shipping : unDiscountedDeliveryFee) === 0 ? (
              <span className="order-summary__free">{t('freeLabel')}</span>
            ) : (
              formatCurrency(summary.fulfillment_method === 'pickup' ? shipping : unDiscountedDeliveryFee)
            )}
          </span>
        </div>

        {summary.delivery_discount_amount > 0 && (
          <>
            <div className="order-summary__row order-summary__row--savings">
              <span className="order-summary__label">{t('basketDeliveryDiscount')}</span>
              <span className="order-summary__value order-summary__value--savings">−{formatCurrency(summary.delivery_discount_amount)}</span>
            </div>
            <div className="order-summary__row">
              <span className="order-summary__label">{t('deliveryFeeAfterDiscount')}</span>
              <span className="order-summary__value">{formatCurrency(shipping)}</span>
            </div>
          </>
        )}

        {/* Coupon Savings */}
        {discountAmount > 0 && (
          <div className="order-summary__row order-summary__row--coupon">
            <span className="order-summary__label">
              {t('couponCodeLabel')} ({appliedCoupon?.coupon_code})
            </span>
            <span className="order-summary__value order-summary__value--savings">
              -{formatCurrency(discountAmount)}
            </span>
          </div>
        )}

        <hr className="order-summary__divider" />

        {/* Grand Total */}
        <div className="order-summary__row order-summary__row--total">
          <span className="order-summary__label order-summary__label--total">{t('grandTotal')}</span>
          <span className="order-summary__value order-summary__value--total">
            {formatCurrency(total)}
          </span>
        </div>
      </div>

      {/* Place Order CTA linked to the checkout-form */}
      <Button
        type="submit"
        form="checkout-form"
        variant="primary"
        size="lg"
        className="order-summary__submit-btn"
        loading={submitting}
        disabled={!isValid || submitting || summary.pricing_ready === false}
      >
        <span className="order-summary__submit-btn-content">
          {!submitting && <Lock size={16} className="order-summary__lock-icon" />}
          <span>{buttonText}</span>
        </span>
      </Button>

      {/* Trust badges bar embedded inside OrderSummary */}
      <CheckoutTrustBar />
    </div>
  );
}
