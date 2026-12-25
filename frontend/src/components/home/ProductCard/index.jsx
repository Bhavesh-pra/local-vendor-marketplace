import { useEffect, useRef, useState } from 'react';
import { choosePack, unitPrice } from '../../../packs.mjs';
import {Watch} from '../../../Deals.jsx';
import { Link } from 'react-router-dom';
import { Plus, Check, Truck, Star } from 'lucide-react';
import { ImageWithFallback } from '../../ui/ImageWithFallback/index.jsx';
import { Button } from '../../ui/Button/index.jsx';
import { formatCurrency } from '../../../utils/formatters.js';
import { productPath } from '../../../constants/routes.js';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

export function ProductCard({ product: item, onAddToCart, isAdding, onClick, eager = false }) {
  const [packId,setPackId] = useState(null);
  const product = choosePack(item, packId);
  const { language, t } = useLanguage();
  const {
    product_id,
    product_name,
    product_name_mr,
    brand,
    selling_price,
    mrp,
    compare_at_price,
    image_url,
    average_rating,
    reviews_count,
    product_status,
    pack_size,
    pack_unit,
    total_stock: listedStock,
  } = product;

  const [justAdded, setJustAdded] = useState(false);
  const addedTimerRef = useRef(null);

  useEffect(() => () => {
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
  }, []);

  const handleAddClick = async () => {
    if (await onAddToCart(product) === false) return;
    setJustAdded(true);
    if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    addedTimerRef.current = setTimeout(() => setJustAdded(false), 750);
  };

  const totalStock = listedStock !== undefined && listedStock !== null
    ? Number(listedStock)
    : (product.variants?.reduce((sum, v) => sum + Number(v.available_stock ?? 0), 0) ?? 0);
  const showLowStock = totalStock > 0 && totalStock <= 5;
  const isDemo = String(product.sku || '').startsWith('DEMO-GROCERY-');
  const isOutOfStock = product_status !== 'active' || totalStock <= 0;
  const freeShipping = product.shipping?.free_shipping === 1 || product.free_shipping === 1;

  const ratingNum = Number(average_rating ?? 0);
  const ratingDisplay = ratingNum.toFixed(1);
  const primaryName = language === 'hi' && product.product_name_hi ? product.product_name_hi : language === 'mr' && product_name_mr ? product_name_mr : product_name;
  const secondaryName = product_name_mr && product_name_mr !== product_name
    ? (language !== 'en' ? product_name : product_name_mr)
    : '';
  const packLabel = [pack_size, pack_unit].filter(Boolean).join(' ') || product.size_or_quantity;
  const listMrp = Number(mrp || compare_at_price || 0);
  const showMrp = listMrp > Number(selling_price || 0);
  const discountPct = showMrp ? Math.round(((listMrp - Number(selling_price)) / listMrp) * 100) : 0;

  return (
    <article className={`product-card ${isOutOfStock ? 'product-card--oos' : ''}`}>
      {/* Image Stage */}
      <Link to={productPath(product_id, product.slug)} state={{packId:product.variant_id}} className="product-card__image-link" tabIndex={-1} aria-hidden="true" onClick={onClick}>
        <div className="product-card__image-wrap">
          <ImageWithFallback
            src={image_url}
            alt={[primaryName, product.size_or_quantity].filter(Boolean).join(' ')}
            eager={eager}
            className="product-card__image"
          />

          {/* Top-left floating status / offer badge */}
          {discountPct >= 5 ? (
            <span className="product-card__badge product-card__badge--offer">{discountPct}% OFF</span>
          ) : showLowStock && !isOutOfStock ? (
            <span className="product-card__badge product-card__badge--amber">
              {t('onlyLeft').replace('{count}', totalStock)}
            </span>
          ) : isOutOfStock ? (
            <span className="product-card__badge product-card__badge--muted">{t('outOfStock')}</span>
          ) : null}

          {/* Top-right pack size pill */}
          {packLabel && (
            <span className="product-card__pack-pill">{packLabel}</span>
          )}

          {/* Subtle botanical leaf accent on hover */}
          <svg className="product-card__leaf-accent" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M19 3C11.5 3.5 6.2 8.2 5 16.5C12.5 16.5 18 11.4 19 3Z" fill="#A3D977" fillOpacity="0.45" />
          </svg>
        </div>
      </Link>

      {/* Body */}
      <div className="product-card__body">
        {brand && <span className="product-card__brand">{brand}</span>}

        <Link to={productPath(product_id, product.slug)} state={{packId:product.variant_id}} className="product-card__name-link" onClick={onClick}>
          <h2 className="product-card__name">
            <span className="product-card__name-primary">{primaryName}</span>
            {secondaryName && <span className="product-card__name-secondary">{secondaryName}</span>}
          </h2>
        </Link>

        {!isDemo&&item.packs?.filter(p=>!Number(p.available_stock)).map(p=><div key={p.variant_id} className="shopping-page promo-area">{p.size}<Watch id={p.variant_id} language={language}/></div>)}
        {!!product.variant_id && !isDemo && <Link className="shop-save" to={'/shopping?pack='+product.variant_id}>♡ {language==='mr'?'आवडत्या वस्तू':language==='hi'?'पसंदीदा':'Favourites'}</Link>}
        {item.packs?.length>1 && <div className="card-packs" role="group" aria-label={primaryName}>
          {item.packs.map(pack=><button type="button" key={pack.variant_id}
            aria-pressed={pack.variant_id===product.variant_id} disabled={!Number(pack.available_stock)||isAdding}
            onClick={()=>setPackId(pack.variant_id)}>{pack.size}</button>)}
        </div>}
        {unitPrice(packLabel,selling_price) && <small className="card-unit">{unitPrice(packLabel,selling_price)}</small>}
        {(ratingNum > 0 || freeShipping) && (
          <div className="product-card__meta">
            {ratingNum > 0 && (
              <span className="product-card__rating">
                <Star size={12} fill="#E9A23B" color="#E9A23B" aria-hidden="true" />
                <span>{ratingDisplay}</span>
                {reviews_count >= 5 && <span className="product-card__reviews">({reviews_count})</span>}
              </span>
            )}
            {freeShipping && (
              <span className="product-card__delivery">
                <Truck size={12} aria-hidden="true" />
                <span>{t('freeDelivery')}</span>
              </span>
            )}
          </div>
        )}

        <div className="product-card__footer">
          <div className="product-card__price-group">
            <span className="product-card__price">{formatCurrency(selling_price)}</span>
            {showMrp && <span className="product-card__mrp">{formatCurrency(listMrp)}</span>}
          </div>
          <Button
            variant="primary"
            size="sm"
            loading={isAdding}
            disabled={isOutOfStock || isDemo}
            onClick={handleAddClick}
            aria-label={t('addToCart') + ': ' + primaryName}
            className={`product-card__add-btn ${justAdded ? 'product-card__add-btn--added' : ''}`}
          >
            {!isDemo && (justAdded ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />)}
            <span>{isDemo ? t('demoNotForSale') : justAdded ? (language === 'mr' ? 'जोडले!' : 'Added!') : t('addToCart')}</span>
          </Button>
        </div>
      </div>
    </article>
  );
}
