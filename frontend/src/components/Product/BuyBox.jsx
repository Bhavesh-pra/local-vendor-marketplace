import { Minus, Plus, ShoppingCart, Store, Truck, Wallet } from 'lucide-react';
import PriceBox from './PriceBox.jsx';
import { useLanguage } from '../../context/useLanguage.js';
import './BuyBox.css';

export default function BuyBox({
  product,
  selectedVariant,
  quantity,
  onQuantityChange,
  onAddToCart,
  onBuyNow,
  isAdding = false,
  shipping,
  purchaseDisabled = false,
  packLabel = '',
  unitPriceLabel = '',
  testListing = false,
}) {
  const { t } = useLanguage();
  const activePrice = Number(selectedVariant ? selectedVariant.selling_price : product.selling_price) || 0;
  const activeMrp = selectedVariant ? selectedVariant.mrp : product.mrp;
  const activeStock = Number(selectedVariant ? selectedVariant.available_stock : (product.variants?.[0]?.available_stock ?? 0));

  const isOutOfStock = activeStock <= 0;
  const isUnavailableForPurchase = isOutOfStock || purchaseDisabled;
  const freeShipping = shipping?.free_shipping === 1 || product.free_shipping === 1;
  const lineTotal = activePrice * quantity;

  const handleIncrement = () => {
    if (quantity < Math.min(activeStock, 99)) {
      onQuantityChange(quantity + 1);
    }
  };

  const handleDecrement = () => {
    if (quantity > 1) {
      onQuantityChange(quantity - 1);
    }
  };

  let stockBadge = null;
  if (!purchaseDisabled) {
    if (isOutOfStock) {
      stockBadge = <span className="stock-badge out-of-stock">{t('outOfStockLabel')}</span>;
    } else if (activeStock <= 5) {
      stockBadge = <span className="stock-badge low-stock">{t('onlyLeftStock').replace('{count}', activeStock)}</span>;
    } else if (activeStock <= 10) {
      stockBadge = <span className="stock-badge limited-stock">{t('limitedStock')}</span>;
    } else {
      stockBadge = <span className="stock-badge in-stock">{t('inStock')}</span>;
    }
  }

  return (
    <div className="buy-box-container">
      {/* Row 1: Price & Availability */}
      <div className="buy-box-header">
        <PriceBox
          price={activePrice}
          mrp={activeMrp}
          packLabel={packLabel}
          unitPriceLabel={unitPriceLabel}
        />
        <div className="buy-box-badges">
          {stockBadge}
          {freeShipping && !purchaseDisabled && (
            <span className="free-delivery-badge">
              <Truck size={13} aria-hidden="true" />
              <span>{t('freeDeliveryLabel')}</span>
            </span>
          )}
        </div>
      </div>

      {/* Row 2: Quantity Stepper + Live Subtotal */}
      {!isUnavailableForPurchase && (
        <div className="buy-box-qty-row">
          <div className="buy-box-qty-group">
            <span className="qty-label">{t('quantity')}</span>
            <div className="qty-stepper">
              <button
                type="button"
                className="qty-step-btn"
                onClick={handleDecrement}
                disabled={quantity <= 1}
                aria-label={t('decreaseQuantity')}
              >
                <Minus size={16} strokeWidth={2.2} aria-hidden="true" />
              </button>
              <span className="qty-current-val" aria-live="polite">{quantity}</span>
              <button
                type="button"
                className="qty-step-btn"
                onClick={handleIncrement}
                disabled={quantity >= Math.min(activeStock, 99)}
                aria-label={t('increaseQuantity')}
              >
                <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          </div>

          {quantity > 1 && (
            <div className="buy-box-subtotal">
              <span className="buy-box-subtotal__label">{t('total')}</span>
              <span className="buy-box-subtotal__value">₹{lineTotal.toLocaleString('en-IN')}</span>
            </div>
          )}
        </div>
      )}

      {/* Row 3: Actions Side-by-Side (Add to Cart primary, Buy Now secondary) */}
      <div className="buy-box-actions-stack">
        <button
          type="button"
          className="buy-box-btn add-to-cart-btn"
          disabled={isUnavailableForPurchase || isAdding}
          onClick={() => onAddToCart(quantity)}
        >
          {!purchaseDisabled && <ShoppingCart size={17} strokeWidth={2.2} aria-hidden="true" />}
          <span>{purchaseDisabled ? t('orderingAtLaunch') : isAdding ? t('adding') : t('addToCart')}</span>
        </button>
        <button
          type="button"
          className="buy-box-btn buy-now-btn"
          disabled={isUnavailableForPurchase || isAdding}
          onClick={() => onBuyNow(quantity)}
        >
          <span>{purchaseDisabled ? t('notForSaleYet') : t('buyNow')}</span>
        </button>
      </div>

      {/* Row 4: Fulfillment Metadata */}
      {!purchaseDisabled && !testListing && (
        <div className="buy-box-fulfillment">
          <div className="buy-box-fulfillment__item">
            <Store size={15} aria-hidden="true" className="buy-box-fulfillment__icon" />
            <span>{t('storePickup')}</span>
          </div>
          <div className="buy-box-fulfillment__item">
            <Wallet size={15} aria-hidden="true" className="buy-box-fulfillment__icon" />
            <span>{t('cashDeliveryPickup')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
