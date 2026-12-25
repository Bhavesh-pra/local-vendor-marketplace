import clubApi from '../../lib/axios';
import { addGuest } from '../../lib/guestBasket.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Info } from 'lucide-react';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { ReviewsSection } from './components/ReviewsSection/index.jsx';
import { ReviewForm } from './components/ReviewForm/index.jsx';
import { ErrorState } from '../../components/ui/ErrorState/index.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useCart } from '../../hooks/useCart.js';
import { useToast } from '../../hooks/useToast.js';
import { useStoreSeo } from '../../hooks/useStoreSeo.js';
import { productIdFrom, productPage } from '../../lib/seo.js';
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
import { optionName } from '../../lib/optionName.js';
import { unitPrice } from '../../packs.mjs';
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
  const packId = useLocation().state?.packId;
  const { productId: segment } = useParams();
  const productId = productIdFrom(segment);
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
  const buyBoxRef = useRef(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [error, setError] = useState(null);
  const [isAdding, setIsAdding] = useState(false);

  // Variant & Purchasing states
  const [selectedId, setSelectedId] = useState(null);
  const [quantity, setQuantity] = useState(1);

  useStoreSeo(loading ? undefined : error || !product ? null : productPage(product));

  // Fetch the product and its optional review section independently.
  const fetchData = useCallback(async () => {
    if (!productId) {
      setError(t('productNotFound'));
      setLoading(false);
      return;
    }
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
      const variants = productData.variants || [];
      const available = variants.filter(v => v.status === 'active' && Number(v.available_stock) > 0);
      setSelectedId((available.find(v=>v.variant_id===packId) || available.find(v => Number(v.is_default) === 1) || available[0] || variants[0])?.variant_id);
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
  }, [productId, t, packId]);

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
  useEffect(()=>{if(isAuthenticated&&selectedId)clubApi.post('/club/view',{id:selectedId}).catch(()=>{})},[isAuthenticated,selectedId]);
  const activeVariant = product?.variants?.find(v => v.variant_id === selectedId);

  // Show mobile sticky purchase bar only after the inline BuyBox scrolls out of view
  useEffect(() => {
    const node = buyBoxRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setShowStickyBar(false);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.bottom < 0);
      },
      { threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [product, selectedId]);

  // Add to cart handler
  const handleAddToCart = useCallback(async (qty) => {
    if (!isAuthenticated) {
      try {
        addGuest(product, activeVariant, qty);
        showToast('success', product.product_name + ' ✓');
      } catch (err) { showToast('error', err.message); }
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
      try { addGuest(product, activeVariant, qty); navigate(ROUTES.CHECKOUT); }
      catch (err) { showToast('error', err.message); }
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

  const testListing = /illustrative/i.test(product.description || product.short_description);
  const testNote = {en:'Test listing. Prices and stock are illustrative.',mr:'चाचणीसाठी किंमत व साठा दाखवला आहे.',hi:'कीमत और स्टॉक परीक्षण के लिए हैं।'}[language];
  const purchaseDisabled = !activeVariant || activeVariant.status !== 'active' || String(product.sku || '').startsWith('DEMO-GROCERY-');
  const primaryName = language === 'hi' && product.product_name_hi ? product.product_name_hi : language === 'mr' && product.product_name_mr ? product.product_name_mr : product.product_name;
  const secondaryName = product.product_name_mr && product.product_name_mr !== product.product_name
    ? (language !== 'en' ? product.product_name : product.product_name_mr)
    : '';
  const canReview = isAuthenticated && role === 'customer' && !purchaseDisabled;
  const selectedVariantDesc = activeVariant ? optionName(activeVariant) : '';
  const activePackLabel = activeVariant?.size || [product.pack_size, product.pack_unit].filter(Boolean).join(' ');
  const activePrice = activeVariant ? activeVariant.selling_price : product.selling_price;
  const activeUnitPrice = unitPrice(activePackLabel, activePrice);
  const showAdminStock = isAuthenticated && (role === 'admin' || role === 'supplier') && activeVariant;
  const stockLevelClass = activeVariant?.available_stock === 0
    ? 'product-details__admin-stock-val--error'
    : activeVariant?.available_stock <= activeVariant?.reorder_level
      ? 'product-details__admin-stock-val--warning'
      : 'product-details__admin-stock-val--success';

  return (
    <PageLayout>
      <div className={`product-details-page container${purchaseDisabled ? ' product-details-page--demo' : ''}`}>
        {/* Hierarchical Breadcrumb Navigation */}
        <Breadcrumbs category={product.category_name || product.category} categorySlug={product.category_slug} productName={primaryName} />

        {/* Two-Column Details Layout */}
        <div className="product-details-grid">
          {/* Left Column: Gallery Section */}
          <div className="product-details-col-left">
            <ProductGallery key={product.product_id} media={product.media} badge={product.badge} productName={primaryName} />
          </div>

          {/* Right Column: Information & Buy Box */}
          <div className="product-details-col-right">
            <div className="product-meta-header">
              <div className="product-title-row">
                <h1 className="product-title-text">
                  <span>{primaryName}</span>
                  {secondaryName && <span className="product-title-text__secondary">{secondaryName}</span>}
                </h1>
                <ShareButton />
              </div>

              {/* Compact meta strip: Brand, Rating, Pack Size & Unit Rate */}
              <div className="product-meta-strip">
                {product.brand && <span className="product-brand-tag">{product.brand}</span>}
                <RatingSummary rating={product.average_rating} reviewsCount={product.reviews_count} />
                {activePackLabel && (
                  <span className="product-pack-chip">{activePackLabel}</span>
                )}
              </div>

              {/* Product Short Description or Listing Notice */}
              {(purchaseDisabled || testListing) ? (
                <div className="product-listing-notice" role="note">
                  <Info size={16} aria-hidden="true" className="product-listing-notice__icon" />
                  <span>{purchaseDisabled ? t('demoCatalogNote') : testNote}</span>
                </div>
              ) : product.short_description ? (
                <p className="product-short-desc">{product.short_description}</p>
              ) : null}
            </div>

            {/* Dynamic Variant Selector */}
            <VariantSelector
              variants={product.variants}
              selectedId={selectedId}
              onSelect={id => { setSelectedId(id); setQuantity(1); }}
            />

            {/* Privileged Stock & Last Movement Date Display */}
            {showAdminStock && (
              <div className="product-details__admin-stock-box">
                <div className="product-details__admin-stock-row">
                  <span className="product-details__admin-stock-label">{t('currentStock')}</span>
                  <span className={`product-details__admin-stock-val ${stockLevelClass}`}>
                    {activeVariant.available_stock} Units
                  </span>
                </div>
                <div className="product-details__admin-stock-row">
                  <span className="product-details__admin-stock-label">{t('lastMovementDate')}</span>
                  <span className="product-details__admin-stock-date">
                    {activeVariant.last_movement_date
                      ? new Date(activeVariant.last_movement_date).toLocaleString('en-IN')
                      : (activeVariant.last_restock_date
                        ? new Date(activeVariant.last_restock_date).toLocaleString('en-IN')
                        : 'None Recorded')}
                  </span>
                </div>
              </div>
            )}

            {/* Conversion Buy Box */}
            <div ref={buyBoxRef}>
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
                packLabel={activePackLabel}
                unitPriceLabel={activeUnitPrice}
                testListing={testListing}
              />
            </div>

            {/* Highlights List */}
            <HighlightsSection specifications={product.specifications} />
          </div>
        </div>

        {/* Bottom Section: Badges and Detailed Tabs */}
        <div className="product-details-bottom">
          {!testListing && <TrustBadges product={product} />}

          <ProductTabs
            description={purchaseDisabled ? t('demoCatalogNote') : testListing ? testNote : product.description}
            specifications={product.specifications}
            warranty={product.warranty}
            shipping={product.shipping}
          />
        </div>

        {/* Reviews Section */}
        <section
          id="product-reviews"
          className={`product-details-page__reviews${canReview && !loading ? ' product-details-page__reviews--with-form' : ''}`}
          aria-label={t('reviews')}
        >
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
        </section>

        {/* Dynamic Recommendations Rails */}
        <RecommendationRails productId={product.product_id} />

        {/* Mobile Sticky Bottom Purchase Panel */}
        <StickyPurchaseBar
          productName={primaryName}
          price={activePrice}
          selectedVariantDesc={selectedVariantDesc}
          isOutOfStock={activeVariant ? activeVariant.available_stock <= 0 : false}
          onAddToCart={() => handleAddToCart(quantity)}
          onBuyNow={() => handleBuyNow(quantity)}
          loading={isAdding}
          purchaseDisabled={purchaseDisabled}
          visible={showStickyBar}
        />
      </div>
    </PageLayout>
  );
}
