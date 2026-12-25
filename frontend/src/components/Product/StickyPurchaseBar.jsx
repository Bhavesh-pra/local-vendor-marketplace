import { useLanguage } from '../../context/useLanguage.js';
import './StickyPurchaseBar.css';

export default function StickyPurchaseBar({
  productName,
  price,
  selectedVariantDesc,
  isOutOfStock,
  onAddToCart,
  onBuyNow,
  loading = false,
  purchaseDisabled = false,
  visible = true
}) {
  const { t } = useLanguage();

  // Demo catalog products are intentionally not orderable. A fixed bar with
  // disabled purchase buttons only blocks content on small screens.
  if (purchaseDisabled) return null;

  return (
    <div className={`sticky-purchase-bar-wrapper${visible ? ' is-visible' : ''}`} aria-hidden={!visible}>
      <div className="sticky-purchase-bar-content">
        <div className="sticky-bar-info">
          <p className="sticky-bar-title">{productName}</p>
          <div className="sticky-bar-meta">
            <span className="sticky-bar-price">₹{parseFloat(price || 0).toLocaleString('en-IN')}</span>
            {selectedVariantDesc && (
              <span className="sticky-bar-variant">{selectedVariantDesc}</span>
            )}
          </div>
        </div>
        <div className="sticky-bar-actions">
          <button
            type="button"
            className="sticky-action-btn primary"
            disabled={isOutOfStock || loading || purchaseDisabled}
            onClick={onAddToCart}
          >
            {purchaseDisabled ? t('orderingAtLaunch') : t('addToCart')}
          </button>
          <button
            type="button"
            className="sticky-action-btn secondary"
            disabled={isOutOfStock || loading || purchaseDisabled}
            onClick={onBuyNow}
          >
            {purchaseDisabled ? t('notForSaleYet') : t('buyNow')}
          </button>
        </div>
      </div>
    </div>
  );
}
