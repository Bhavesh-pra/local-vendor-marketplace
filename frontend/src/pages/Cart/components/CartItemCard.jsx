import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Minus, Plus } from 'lucide-react';
import { ImageWithFallback } from '../../../components/ui/ImageWithFallback/index.jsx';
import { formatCurrency } from '../../../utils/formatters.js';
import { productPath } from '../../../constants/routes.js';
import { useLanguage } from '../../../context/useLanguage.js';
import './CartItemCard.css';

export function CartItemCard({ item, onUpdateQuantity, onRemoveItem, pending = false }) {
  const { t, language } = useLanguage();
  const {
    cart_item_id,
    product_id,
    product_name,
    product_name_mr,
    product_name_hi,
    image_url,
    quantity,
    unit_price,
    mrp,
    size,
    color,
    available_stock,
    brand,
  } = item;

  const [qtyPulse, setQtyPulse] = useState('');
  const pulseTimerRef = useRef(null);

  useEffect(() => () => {
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
  }, []);

  const triggerPulse = (dir) => {
    setQtyPulse('');
    requestAnimationFrame(() => {
      setQtyPulse(dir);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = setTimeout(() => setQtyPulse(''), 360);
    });
  };

  const handleDecrement = () => {
    if (quantity > 1) {
      triggerPulse('down');
      onUpdateQuantity(cart_item_id, quantity - 1);
    }
  };

  const handleIncrement = () => {
    if (quantity < available_stock) {
      triggerPulse('up');
      onUpdateQuantity(cart_item_id, quantity + 1);
    }
  };

  const hasVariants = size || (color && color !== 'Default' && color !== 'none');
  const displayName = language === 'hi' && product_name_hi ? product_name_hi : language === 'mr' && product_name_mr ? product_name_mr : product_name;

  return (
    <div className={`cart-item-card ${available_stock === 0 ? 'cart-item-card--oos' : ''}`} aria-busy={pending}>
      {/* Product Image */}
      <div className="cart-item-card__image-container">
        <Link to={productPath(product_id)} tabIndex={-1} aria-hidden="true">
          <ImageWithFallback
            src={image_url}
            alt={displayName || 'Product'}
            className="cart-item-card__image"
          />
        </Link>
      </div>

      {/* Main Details Area */}
      <div className="cart-item-card__details">
        {/* Brand */}
        {brand && (
          <span className="cart-item-card__brand">{brand}</span>
        )}

        {/* Product Name */}
        <Link to={productPath(product_id)} className="cart-item-card__name-link">
          <h3 className="cart-item-card__name">{displayName}</h3>
        </Link>
        
        {/* Variants: Color • Size */}
        {hasVariants && (
          <div className="cart-item-card__variants">
            {color && color !== 'Default' && color !== 'none' && (
              <span className="cart-item-card__variant-item">
                <span className="cart-item-card__variant-label">{t('color')}</span> {color}
              </span>
            )}
            {color && color !== 'Default' && color !== 'none' && size && (
              <span className="cart-item-card__variant-separator">•</span>
            )}
            {size && (
              <span className="cart-item-card__variant-item">
                <span className="cart-item-card__variant-label">{t('size')}</span> {size}
              </span>
            )}
          </div>
        )}

        {/* Stock Status Badge */}
        <div className="cart-item-card__stock-status">
          {available_stock === 0 ? (
            <span className="cart-item-card__stock cart-item-card__stock--oos">
              <span className="cart-item-card__stock-dot cart-item-card__stock-dot--oos"></span>
              {t('outOfStock')}
            </span>
          ) : available_stock <= 5 ? (
            <span className="cart-item-card__stock cart-item-card__stock--low">
              <span className="cart-item-card__stock-dot cart-item-card__stock-dot--low"></span>
              {t('onlyLeft').replace('{count}', String(available_stock))}
            </span>
          ) : (
            <span className="cart-item-card__stock cart-item-card__stock--in">
              <span className="cart-item-card__stock-dot cart-item-card__stock-dot--in"></span>
              {t('inStock')}
            </span>
          )}
        </div>

        {/* Quantity Controls Stepper at bottom-left */}
        <div className="cart-item-card__stepper-container">
          <div className="cart-item-card__stepper">
            <button
              type="button"
              className={`cart-item-card__stepper-btn cart-item-card__stepper-btn--minus ${qtyPulse === 'down' ? 'is-pulsing' : ''}`}
              onClick={handleDecrement}
              disabled={pending || quantity <= 1 || available_stock === 0}
              aria-label={t('decreaseQuantity')}
            >
              <Minus size={14} />
            </button>
            <span className={`cart-item-card__stepper-val ${qtyPulse ? `cart-item-card__stepper-val--${qtyPulse}` : ''}`}>{quantity}</span>
            <button
              type="button"
              className={`cart-item-card__stepper-btn cart-item-card__stepper-btn--plus ${qtyPulse === 'up' ? 'is-pulsing' : ''}`}
              onClick={handleIncrement}
              disabled={pending || quantity >= available_stock || available_stock === 0}
              aria-label={t('increaseQuantity')}
            >
              <Plus size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Right Side: Pricing and Actions */}
      <div className="cart-item-card__right-panel">
        <div className="cart-item-card__pricing">
          <span className="cart-item-card__price">{formatCurrency(unit_price)}</span>
          {mrp > unit_price && (
            <span className="cart-item-card__mrp">{formatCurrency(mrp)}</span>
          )}
        </div>

        <div className="cart-item-card__actions">
          <button
            type="button"
            className="cart-item-card__action-btn cart-item-card__action-btn--remove"
            onClick={() => onRemoveItem(cart_item_id)}
            aria-label={t('removeCartItem')}
            disabled={pending}
          >
            <Trash2 size={18} />
          </button>
        </div>
        {pending && <span className="cart-item-card__updating" role="status">Updating…</span>}
      </div>
    </div>
  );
}
