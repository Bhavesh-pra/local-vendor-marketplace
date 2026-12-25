import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Tag } from 'lucide-react';
import { formatCurrency } from '../../../../utils/formatters.js';
import { ROUTES } from '../../../../constants/routes.js';
import { useToast } from '../../../../hooks/useToast.js';
import { useLanguage } from '../../../../context/useLanguage.js';
import './index.css';

export function CartSummary({
  items,
  summary,
  appliedCouponCode,
  summaryLoading = false,
  summaryError = null,
  onRetrySummary,
  onApplyCoupon,
  onRemoveCoupon
}) {
  const { showToast } = useToast();
  const { t } = useLanguage();
  const [promoCode, setPromoCode] = useState('');

  const sellingSubtotal = summary.subtotal;
  const totalQty = items.reduce((sum, item) => sum + item.quantity, 0);
  const shipping = summary.shipping_fee;
  const tax = summary.tax_amount;
  const discountAmount = summary.coupon_savings;
  const total = summary.final_total;
  const isApplied = !!appliedCouponCode;

  const handleApplyPromo = async (e) => {
    e.preventDefault();
    if (!promoCode.trim()) {
      showToast('error', t('invalidCoupon'));
      return;
    }
    try {
      await onApplyCoupon(promoCode.trim());
    } catch (err) {
      showToast('error', err.message || t('couponApplyFailed'));
    }
  };

  const handleRemovePromo = () => {
    onRemoveCoupon();
    setPromoCode('');
  };

  return (
    <div className="cart-summary-container">
      <div className="cart-summary-card">
        <div className="cart-summary-card__header">
          <h2 className="cart-summary-card__title">{t('orderSummary')}</h2>
          <span className="cart-summary-card__qty">{totalQty} {totalQty === 1 ? t('item') : t('items')}</span>
        </div>

        {summaryLoading && <p className="cart-summary-card__status" role="status">Updating totals…</p>}
        {summaryError && (
          <div className="cart-summary-card__error" role="alert">
            <p>{summaryError}</p>
            <button type="button" onClick={onRetrySummary} disabled={summaryLoading}>
              {t('retryLoad')}
            </button>
          </div>
        )}

        {/* Promo Code Input Form */}
        <form onSubmit={handleApplyPromo} className="cart-summary-card__promo-form">
          <div className="cart-promo-input-group">
            <Tag size={16} className="cart-promo-input-group__icon" />
            <input
              type="text"
              placeholder={t('enterCouponCode')}
              value={isApplied ? appliedCouponCode : promoCode}
              onChange={(e) => setPromoCode(e.target.value)}
              className="cart-promo-input-group__field"
              aria-label={t('enterCouponCode')}
              disabled={isApplied}
            />
            {isApplied ? (
              <button
                type="button"
                className="cart-promo-input-group__btn cart-promo-input-group__btn--remove"
                onClick={handleRemovePromo}
              >
                {t('removeCoupon')}
              </button>
            ) : (
              <button
                type="submit"
                className="cart-promo-input-group__btn"
              >
                {t('apply')}
              </button>
            )}
          </div>
        </form>

        {/* Calculation Rows */}
        <div className="cart-summary-card__rows">
          {/* MRP Subtotal */}
          <div className="cart-summary-card__row">
            <span className="cart-summary-card__label">{t('originalPrice')}</span>
            <span className="cart-summary-card__value">{formatCurrency(summary.original_price)}</span>
          </div>

          {/* Product markdown discount */}
          {summary.discount_amount > 0 && (
            <div className="cart-summary-card__row cart-summary-card__row--savings">
              <span className="cart-summary-card__label">{t('productDiscount')}</span>
              <span className="cart-summary-card__value cart-summary-card__value--savings">
                -{formatCurrency(summary.discount_amount)}
              </span>
            </div>
          )}

          {/* Selling Price Subtotal */}
          <div className="cart-summary-card__row">
            <span className="cart-summary-card__label">{t('subtotal')}</span>
            <span className="cart-summary-card__value">{formatCurrency(sellingSubtotal)}</span>
          </div>

          {/* Shipping */}
          <div className="cart-summary-card__row">
            <span className="cart-summary-card__label">{t('deliveryFee')}</span>
            <span className="cart-summary-card__value">
              {summary.pricing_ready === false ? (
                <span>{t('atCheckout')}</span>
              ) : shipping === 0 ? (
                <span>{t('atCheckout')}</span>
              ) : (
                formatCurrency(shipping)
              )}
            </span>
          </div>

          {/* Coupon Discount */}
          {discountAmount > 0 && (
            <div className="cart-summary-card__row cart-summary-card__row--coupon">
            <span className="cart-summary-card__label">{t('couponSavings')}</span>
              <span className="cart-summary-card__value cart-summary-card__value--savings">
                -{formatCurrency(discountAmount)}
              </span>
            </div>
          )}

          {/* Estimated tax */}
          <div className="cart-summary-card__row">
            <span className="cart-summary-card__label">{t('estimatedTax')}</span>
            <span className="cart-summary-card__value">{formatCurrency(tax)}</span>
          </div>

          {/* Divider */}
          <div className="cart-summary-card__divider"></div>

          {/* Grand Total */}
          <div className="cart-summary-card__row cart-summary-card__row--total">
            <span className="cart-summary-card__label cart-summary-card__label--total">{t('total')}</span>
            <span className="cart-summary-card__value cart-summary-card__value--total">{summaryLoading ? '—' : formatCurrency(total)}</span>
          </div>
        </div>

        {/* Checkout CTA */}
        {summaryError || summaryLoading ? (
          <button type="button" className="btn btn--primary btn--lg cart-summary-card__checkout-btn" disabled>
            <span>{t('proceedCheckout')}</span>
            <span className="cart-summary-card__arrow">&rarr;</span>
          </button>
        ) : (
          <Link to={ROUTES.CHECKOUT} state={{coupon:summary.coupon_valid?appliedCouponCode:null}} className="btn btn--primary btn--lg cart-summary-card__checkout-btn">
            <span>{t('proceedCheckout')}</span>
            <span className="cart-summary-card__arrow">&rarr;</span>
          </Link>
        )}

      </div>
    </div>
  );
}
