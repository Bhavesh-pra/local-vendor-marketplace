import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { ReviewsSection } from './components/ReviewsSection/index.jsx';
import { ReviewForm } from './components/ReviewForm/index.jsx';
import { ErrorState } from '../../components/ui/ErrorState/index.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useCart } from '../../hooks/useCart.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { getProduct } from '../../services/productService.js';
import { getReviews } from '../../services/reviewService.js';
import { createCart, addCartItem } from '../../services/cartService.js';
import { ROUTES } from '../../constants/routes.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import { useTelemetry } from '../../hooks/useTelemetry.js';
import { useLanguage } from '../../context/useLanguage.js';
import { getItem, setItem } from '../../utils/storage.js';

// New Experience Components
import Breadcrumbs from '../../components/Product/Breadcrumbs.jsx';
import HighlightsSection from '../../components/Product/HighlightsSection.jsx';
import RatingSummary from '../../components/Product/RatingSummary.jsx';
import VariantSelector from '../../components/Product/VariantSelector.jsx';
import BuyBox from '../../components/Product/BuyBox.jsx';
import TrustBadges from '../../components/Product/TrustBadges.jsx';
import ProductTabs from '../../components/Product/ProductTabs.jsx';
import { RecommendationRails } from '../../components/home/RecommendationRails/index.jsx';
import ShareButton from '../../components/Product/ShareButton.jsx';
import StickyPurchaseBar from '../../components/Product/StickyPurchaseBar.jsx';
import ProductGallery from '../../components/Product/ProductGallery.jsx';

import './index.css';

/**
 * ProductDetails Page — displays the product details, reviews, and related products recommendations.
 */
export default function ProductDetails() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, role } = useAuth();
  const { cartId, setCartId, incrementCount } = useCart();
  const { showToast } = useToast();
  const { trackEvent } = useTelemetry();
  const { language, t } = useLanguage();

  // Data states
  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [visibleCount, setVisibleCount] = useState(3);
  const [reviewsHasNext, setReviewsHasNext] = useState(false);
  const [reviewsTotalCount, setReviewsTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState('');
  const fetchRequestRef = useRef(0);
  const [error, setError] = useState(null);
  const [isAdding, setIsAdding] = useState(false);

  // Variant & Purchasing states
  const [selectedColor, setSelectedColor] = useState('Default');
  const [selectedSize, setSelectedSize] = useState('');
  const [quantity, setQuantity] = useState(1);

  useDocumentTitle(product
    ? (language === 'mr' && product.product_name_mr ? product.product_name_mr : product.product_name)
    : error ? t('productErrorTitle') : t('loadingProduct'));

  // Fetch the product and its optional review section independently.
  const fetchData = useCallback(async () => {
    const requestId = ++fetchRequestRef.current;
    setLoading(true);
    setReviewsLoading(true);
    setError(null);
    setReviewsError('');

    const reviewsRequest = getReviews(productId, { page: 1, limit: 3 }).then(
      (response) => ({ response }),
      (reviewError) => ({ reviewError })
    );

    try {
      const productData = await getProduct(productId, { includeRelated: false });
      if (!productData || typeof productData !== 'object' || productData.product_id == null) {
        throw new Error('The product response was incomplete.');
      }
      if (requestId !== fetchRequestRef.current) return;

      setProduct(productData);

      // Auto-select first/default variant parameters
      const defaultVar = productData.variants?.find(v => v.is_default === 1) || productData.variants?.[0];
      if (defaultVar) {
        setSelectedColor(defaultVar.color || 'Default');
        setSelectedSize(defaultVar.size || '');
      }
      setQuantity(1);
    } catch (err) {
      if (requestId === fetchRequestRef.current) {
        setError(err.response?.status === 404 ? t('productNotFound') : t('productLoadError'));
      }
    } finally {
      if (requestId === fetchRequestRef.current) setLoading(false);
    }

    const reviewResult = await reviewsRequest;
    if (requestId !== fetchRequestRef.current) return;
    if (reviewResult.reviewError || !reviewResult.response || !Array.isArray(reviewResult.response.reviews)) {
      setReviews([]);
      setVisibleCount(3);
      setReviewsHasNext(false);
      setReviewsTotalCount(0);
      setReviewsError(t('reviewsLoadError'));
    } else {
      const reviewsResponse = reviewResult.response;
      setReviews(reviewsResponse.reviews);
      setVisibleCount(3);
      setReviewsHasNext(Boolean(reviewsResponse.has_next));
      setReviewsTotalCount(Number.isFinite(Number(reviewsResponse.total_count)) ? Number(reviewsResponse.total_count) : reviewsResponse.reviews.length);
    }
    setReviewsLoading(false);
  }, [productId, t]);

  useEffect(() => {
    fetchData();
    return () => { fetchRequestRef.current += 1; };
  }, [fetchData]);

  // Log visited product for recently viewed tracking
  useEffect(() => {
    if (product) {
      const storedValue = getItem('recentlyViewed');
      const stored = Array.isArray(storedValue)
        ? storedValue.filter((item) => item && typeof item === 'object'
          && item.product_id != null
          && item.product_status === 'active'
          && item.category_id != null)
        : [];
      const filtered = stored.filter(p => p.product_id !== product.product_id);
      filtered.unshift({
        product_id: product.product_id,
        product_name: product.product_name,
        category_id: product.category_id,
        category: product.category_name || product.category || 'Product',
        selling_price: product.selling_price,
        mrp: product.mrp || product.selling_price,
        image_url: product.image_url,
        average_rating: product.average_rating || 0,
        badge: product.badge || null,
        product_status: product.product_status
      });
      // Limit to 10 items
      setItem('recentlyViewed', filtered.slice(0, 10));

      // Telemetry product view
      trackEvent('product_view', {
        productId: product.product_id,
        categoryId: product.category_id
      });
    }
  }, [product, trackEvent]);

  const refreshReviews = useCallback(async () => {
    setReviewsLoading(true);
    setReviewsError('');
    try {
      const data = await getReviews(productId, { page: 1, limit: 3 });
      if (!data || !Array.isArray(data.reviews)) throw new Error('The review response was incomplete.');
      setReviews(data.reviews);
      setVisibleCount(3);
      setReviewsHasNext(Boolean(data.has_next));
      setReviewsTotalCount(Number.isFinite(Number(data.total_count)) ? Number(data.total_count) : data.reviews.length);
    } catch {
      setReviewsError(t('reviewsLoadError'));
    } finally {
      setReviewsLoading(false);
    }
  }, [productId, t]);

  const loadMoreReviews = useCallback(async () => {
    if (visibleCount < reviews.length) {
      setVisibleCount(prev => Math.min(prev + 10, reviews.length));
      return;
    }

    const calcPage = Math.floor((reviews.length - 3) / 10) + 2;

    try {
      const data = await getReviews(productId, { page: calcPage, limit: 10 });
      const newReviews = data.reviews || [];
      setReviews(prev => [...prev, ...newReviews]);
      setVisibleCount(prev => prev + newReviews.length);
      setReviewsHasNext(data.has_next || false);
      setReviewsTotalCount(data.total_count || 0);
      setReviewsError('');
    } catch {
      setReviewsError(t('reviewsLoadError'));
    }
  }, [productId, reviews.length, visibleCount, t]);

  const showLessReviews = useCallback(() => {
    setVisibleCount(3);
  }, []);

  // Get active selected variant
  const activeVariant = product?.variants?.find(
    v => (v.color || 'Default') === selectedColor && (selectedSize ? v.size === selectedSize : true)
  ) || product?.variants?.[0];

  // Add to cart handler
  const handleAddToCart = useCallback(async (qty) => {
    if (!isAuthenticated) {
      showToast('info', 'Please log in to add items to your cart.');
      return;
    }
    if (!product) return;

    setIsAdding(true);
    try {
      let activeCartId = cartId;
      if (!activeCartId) {
        const newCart = await createCart();
        activeCartId = newCart.cart_id ?? newCart.id;
        setCartId(activeCartId);
      }

      // Add to cart with variant override if active
      const payload = {
        cart_id: activeCartId,
        product_id: product.product_id,
        quantity: qty,
        variant_id: activeVariant?.variant_id || null
      };

      await addCartItem(payload);
      incrementCount(qty);
      showToast('success', `${qty} × ${product.product_name} added to cart!`);
      trackEvent('add_to_cart', {
        productId: product.product_id,
        categoryId: product.category_id,
        metadata: { quantity: qty }
      });
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to add item to cart.'));
    } finally {
      setIsAdding(false);
    }
  }, [isAuthenticated, product, activeVariant, cartId, setCartId, incrementCount, showToast, trackEvent]);

  // Buy Now handler
  const handleBuyNow = useCallback(async (qty) => {
    if (!isAuthenticated) {
      showToast('info', 'Please log in to make a purchase.');
      return;
    }
    if (!product) return;

    setIsAdding(true);
    try {
      let activeCartId = cartId;
      if (!activeCartId) {
        const newCart = await createCart();
        activeCartId = newCart.cart_id ?? newCart.id;
        setCartId(activeCartId);
      }

      const payload = {
        cart_id: activeCartId,
        product_id: product.product_id,
        quantity: qty,
        variant_id: activeVariant?.variant_id || null
      };

      await addCartItem(payload);
      incrementCount(qty);
      showToast('success', `Proceeding to checkout with ${qty} × ${product.product_name}.`);
      navigate(ROUTES.CHECKOUT);
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to add item to cart.'));
    } finally {
      setIsAdding(false);
    }
  }, [isAuthenticated, product, activeVariant, cartId, setCartId, incrementCount, showToast, navigate]);

  if (error) {
    return (
      <PageLayout>
        <div className="product-details-page__error container">
          <ErrorState message={error} onRetry={fetchData} />
        </div>
      </PageLayout>
    );
  }

  if (loading || !product) {
    return (
      <PageLayout>
        <div className="product-details-loading container">
          <div className="loading-spinner"></div>
          <p>{t('loadingProduct')}</p>
        </div>
      </PageLayout>
    );
  }

  const purchaseDisabled = String(product.sku || '').startsWith('DEMO-GROCERY-');
  const primaryName = language === 'mr' && product.product_name_mr ? product.product_name_mr : product.product_name;
  const secondaryName = product.product_name_mr && product.product_name_mr !== product.product_name
    ? (language === 'mr' ? product.product_name : product.product_name_mr)
    : '';
  const canReview = isAuthenticated && role === 'customer' && !purchaseDisabled;
  const selectedVariantDesc = activeVariant
    ? [activeVariant.color && activeVariant.color !== 'Default' ? `${t('color')}: ${activeVariant.color}` : '', activeVariant.size ? `${t('size')}: ${activeVariant.size}` : ''].filter(Boolean).join(' · ')
    : '';

  return (
    <PageLayout>
      <div className={`product-details-page container${purchaseDisabled ? ' product-details-page--demo' : ''}`}>
        {/* Hierarchical Breadcrumb Navigation */}
        <Breadcrumbs category={product.category_name || product.category} categorySlug={product.category_slug} productName={primaryName} />

        {/* Two-Column Details Layout */}
        <div className="product-details-grid">
          {/* Left Column: Gallery Section */}
          <div className="product-details-col-left">
            <ProductGallery media={product.media} badge={product.badge} productName={primaryName} />
          </div>

          {/* Right Column: Information & Buy Box */}
          <div className="product-details-col-right">
            <div className="product-meta-header">
              {product.brand && <span className="product-brand-tag">{product.brand}</span>}
              <h1 className="product-title-text">
                <span>{primaryName}</span>
                {secondaryName && <span className="product-title-text__secondary">{secondaryName}</span>}
              </h1>
              {(product.pack_size || product.pack_unit) && (
                <p className="product-pack-size">
                  {t('packSize').replace('{size}', activeVariant?.size || [product.pack_size, product.pack_unit].filter(Boolean).join(' '))}
                </p>
              )}
              
              {/* Star Rating Widget + Share inline */}
              <div className="meta-rating-share">
                <RatingSummary rating={product.average_rating} reviewsCount={product.reviews_count} />
                <ShareButton />
              </div>
              
              {/* Product Short Description */}
              {(purchaseDisabled || product.short_description) && (
                <p className="product-short-desc">{purchaseDisabled ? t('demoCatalogNote') : product.short_description}</p>
              )}
            </div>

            {/* Highlights List */}
            <HighlightsSection specifications={product.specifications} />

            {/* Dynamic Variant Selector */}
            <VariantSelector
              variants={product.variants}
              selectedColor={selectedColor}
              selectedSize={selectedSize}
              onSelectColor={setSelectedColor}
              onSelectSize={setSelectedSize}
            />

            {/* Privileged Stock & Last Movement Date Display */}
            {isAuthenticated && (role === 'admin' || role === 'supplier') && activeVariant && (
              <div className="product-details__admin-stock-box" style={{
                background: 'var(--color-bg-hover)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '16px',
                margin: '16px 0',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--color-text-muted)', letterSpacing: '0.5px' }}>{t('currentStock')}</span>
                  <span style={{ 
                    fontWeight: '700', 
                    fontSize: '15px',
                    color: activeVariant.available_stock === 0 ? 'var(--color-danger)' : activeVariant.available_stock <= activeVariant.reorder_level ? 'var(--color-warning)' : 'var(--color-success)'
                  }}>
                    {activeVariant.available_stock} Units
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--color-text-muted)', letterSpacing: '0.5px' }}>{t('lastMovementDate')}</span>
                  <span style={{ fontSize: '13px', fontWeight: '500', color: 'var(--color-text)' }}>
                    {activeVariant.last_movement_date 
                      ? new Date(activeVariant.last_movement_date).toLocaleString('en-IN') 
                      : (activeVariant.last_restock_date 
                          ? new Date(activeVariant.last_restock_date).toLocaleString('en-IN') 
                          : 'None Recorded')}
                  </span>
                </div>
              </div>
            )}

            {/* Sticky/Conversion Buy Box */}
            <BuyBox
              product={product}
              selectedVariant={activeVariant}
              quantity={quantity}
              onQuantityChange={setQuantity}
              onAddToCart={handleAddToCart}
              onBuyNow={handleBuyNow}
              isAdding={isAdding}
              shipping={product.shipping}
              warranty={product.warranty}
              purchaseDisabled={purchaseDisabled}
            />
          </div>
        </div>

        {/* Bottom Section: Badges and Detailed Tabs */}
        <div className="product-details-bottom">
          <TrustBadges product={product} />

          <ProductTabs
            description={purchaseDisabled ? t('demoCatalogNote') : product.description}
            specifications={product.specifications}
            warranty={product.warranty}
            shipping={product.shipping}
          />
        </div>

        {/* Reviews Section */}
        <div className="product-details-page__reviews">
          <ReviewsSection
            reviews={reviews}
            loading={reviewsLoading}
            error={reviewsError}
            onRetry={refreshReviews}
            visibleCount={visibleCount}
            hasNext={visibleCount < reviews.length || reviewsHasNext}
            totalCount={reviewsTotalCount}
            onLoadMore={loadMoreReviews}
            onShowLess={showLessReviews}
          />

          {/* Review submission form */}
          {canReview && !loading && (
            <ReviewForm productId={productId} onSubmitSuccess={refreshReviews} />
          )}
        </div>

        {/* Dynamic Recommendations Rails */}
        <RecommendationRails productId={product.product_id} />

        {/* Mobile Sticky Bottom Purchase Panel */}
        <StickyPurchaseBar
          productName={primaryName}
          price={activeVariant ? activeVariant.selling_price : product.selling_price}
          selectedVariantDesc={selectedVariantDesc}
          isOutOfStock={activeVariant ? activeVariant.available_stock <= 0 : false}
          onAddToCart={() => handleAddToCart(quantity)}
          onBuyNow={() => handleBuyNow(quantity)}
          loading={isAdding}
          purchaseDisabled={purchaseDisabled}
        />
      </div>
    </PageLayout>
  );
}
