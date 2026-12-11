import { Link } from 'react-router-dom';
import { ImageWithFallback } from '../../ui/ImageWithFallback/index.jsx';
import { Button } from '../../ui/Button/index.jsx';
import { formatCurrency } from '../../../utils/formatters.js';
import { productPath } from '../../../constants/routes.js';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

/**
 * ProductCard — vertical standing rectangle card replicating the requested design.
 * Structure:
 * - Image area with padding, gradient background, and a wishlist overlay button.
 * - Details area:
 *   - Bold title
 *   - Pill badges (Rating, Delivery status, Stock)
 *   - Muted product description (clamped)
 *   - Footer row: Price label + value on left, Add to Cart button on right.
 */
export function ProductCard({ product, onAddToCart, isAdding, onClick }) {
  const { language, t } = useLanguage();
  const {
    product_id,
    product_name,
    product_name_mr,
    selling_price,
    image_url,
    average_rating,
    reviews_count,
    product_status,
    pack_size,
    pack_unit,
    total_stock: listedStock,
  } = product;


  const totalStock = listedStock !== undefined && listedStock !== null
    ? Number(listedStock)
    : (product.variants?.reduce((sum, v) => sum + (v.available_stock ?? 0), 0) ?? 0);
  const showLowStock = totalStock > 0 && totalStock <= 5;
  const isDemo = String(product.sku || '').startsWith('DEMO-GROCERY-');
  const isOutOfStock = product_status !== 'active' || totalStock <= 0;
  const freeShipping = product.shipping?.free_shipping === 1 || product.free_shipping === 1;

  const ratingDisplay = typeof average_rating === 'number' ? average_rating.toFixed(1) : '0.0';
  const primaryName = language === 'mr' && product_name_mr ? product_name_mr : product_name;
  const secondaryName = product_name_mr && product_name_mr !== product_name
    ? (language === 'mr' ? product_name : product_name_mr)
    : '';

  return (
    <article className="product-card">
      {/* Image Container */}
      <Link to={productPath(product_id)} className="product-card__image-link" tabIndex={-1} aria-hidden="true" onClick={onClick}>
        <div className="product-card__image-wrap">
          <ImageWithFallback
            src={image_url}
            alt={primaryName}
            className="product-card__image"
          />
        </div>
      </Link>

      {/* Body */}
      <div className="product-card__body">
        {/* Title */}
        <Link to={productPath(product_id)} className="product-card__name-link stretched-link" onClick={onClick}>
          <h2 className="product-card__name">
            <span className="product-card__name-primary">{primaryName}</span>
            {secondaryName && <span className="product-card__name-secondary">{secondaryName}</span>}
          </h2>
        </Link>

        {(pack_size || pack_unit) && <p className="product-card__pack-size">{[pack_size, pack_unit].filter(Boolean).join(' ')}</p>}

        {/* Price */}
        <div className="product-card__price-row">
          <span className="price-current">{formatCurrency(selling_price)}</span>
        </div>

        {/* Rating */}
        {average_rating > 0 && (
          <div className="product-card__rating-row">
            <span className="product-card__rating">★ {ratingDisplay}{reviews_count >= 5 ? ` (${reviews_count})` : ''}</span>
          </div>
        )}

        {/* Delivery */}
        {freeShipping && (
          <div className="product-card__delivery-row">
            <span className="free-delivery-badge">{t('freeDelivery')}</span>
          </div>
        )}

        {/* Description */}
        {product.description && (
          <p className="product-card__description">
            {product.description}
          </p>
        )}

        {/* Stock Status (Urgency signal right before button) */}
        {(isOutOfStock || showLowStock) && (
          <div className="product-card__stock-row">
            {isOutOfStock ? (
              <span className="product-card__stock product-card__stock--oos">{t('outOfStock')}</span>
            ) : (
              <span className="product-card__stock product-card__stock--low">{t('onlyLeft').replace('{count}', totalStock)}</span>
            )}
          </div>
        )}

        {/* CTA Button Block */}
        <div className="product-card__cta-block">
          <Button
            variant="primary"
            size="sm"
            loading={isAdding}
            disabled={isOutOfStock || isDemo}
            onClick={() => onAddToCart(product)}
            aria-label={t('addToCart') + ': ' + primaryName}
            className="product-card__add-btn"
          >
            {isDemo ? t('demoNotForSale') : t('addToCart')}
          </Button>
        </div>
      </div>
    </article>
  );
}
