import { StoreHighlights } from './StoreHighlights.jsx';
import { addGuest } from '../../lib/guestBasket.js';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { DiscoveryBar } from '../../components/home/DiscoveryBar/index.jsx';
import { ProductGrid } from '../../components/home/ProductGrid/index.jsx';
import { FilterSidebar } from '../../components/home/FilterSidebar/index.jsx';
import { ActiveChips } from '../../components/home/ActiveChips/index.jsx';
import { MobileSortSheet } from '../../components/home/MobileSortSheet/index.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useCart } from '../../hooks/useCart.js';
import { useToast } from '../../hooks/useToast.js';
import { useStoreSeo } from '../../hooks/useStoreSeo.js';
import { categoryPage, categoryPath, hasFilters, homePage, isPublicProduct } from '../../lib/seo.js';
import { STORE } from '../../config/store.js';
import { useTelemetry } from '../../hooks/useTelemetry.js';
import { useLanguage } from '../../context/useLanguage.js';
import { getProduct, getProducts, getStoreCategories } from '../../services/productService.js';
import { getCarts, createCart, addCartItem } from '../../services/cartService.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import { ALL_CATEGORIES } from '../../constants/categories.js';
import './index.css';

const ALL_TAB = { ...ALL_CATEGORIES, id: 0 };
function toggleValue(list, item) {
  const selected = new Set(list.split(',').filter(Boolean));
  if (selected.has(item)) selected.delete(item);
  else selected.add(item);
  return [...selected].join(',');
}
const DEBOUNCE_MS = 300;
const SIDEBAR_COLLAPSED_STORAGE_KEY = 'sidebarCollapsed';

const readSidebarPreference = () => {
  try {
    // The persisted key represents "collapsed"; invert it to get visibility.
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'false';
  } catch {
    return false;
  }
};

const readHomeScrollPosition = () => {
  try {
    const value = Number.parseInt(window.sessionStorage.getItem('homeScrollPosition'), 10);
    return Number.isFinite(value) && value >= 0 ? value : null;
  } catch {
    return null;
  }
};

const SORT_OPTIONS = [
  { value: 'relevance', labelKey: 'relevance' },
  { value: 'popularity', labelKey: 'popularity' },
  { value: 'newest', labelKey: 'newest' },
  { value: 'price_asc', labelKey: 'priceLowHigh' },
  { value: 'price_desc', labelKey: 'priceHighLow' },
  { value: 'rating_desc', labelKey: 'topRated' },
];

/**
 * Home page — orchestrates data fetching and state for all home components.
 */
export default function Home() {
  const { t, language } = useLanguage();

  const { isAuthenticated } = useAuth();
  const { cartId, setCartId, incrementCount } = useCart();
  const { showToast } = useToast();
  const { trackEvent } = useTelemetry();

  // Data state
  const [products, setProducts] = useState([]);
  const [categoryTabs, setCategoryTabs] = useState([ALL_TAB]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState(false);
  const [categoryRetryCount, setCategoryRetryCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // URL driven discovery state
  const [searchParams] = useSearchParams();
  const { categorySlug } = useParams();
  const navigate = useNavigate();
  const setSearchParams = useCallback(update => {
    const current = new URLSearchParams(searchParams);
    if (categorySlug) current.set('category', categorySlug);
    const next = update(current);
    const category = next.get('category');
    const single = category && category !== 'all' && !category.includes(',') && !next.has('q');
    if (single || category === 'all') next.delete('category');
    const pathname = single ? categoryPath(category) : next.size ? '/search' : '/';
    navigate({ pathname, search: next.toString() }, { replace: !!searchParams.get('q') && next.has('q') && searchParams.get('q') !== next.get('q') });
  }, [categorySlug, navigate, searchParams]);
  const q = searchParams.get('q') || '';
  const activeCategory = categorySlug || searchParams.get('category') || 'all';
  const selected = categoryTabs.find(tab => tab.slug === activeCategory);
  const filtered = hasFilters(searchParams);
  const page = activeCategory === 'all' || activeCategory.includes(',') ? { ...homePage(STORE.phone), index: !filtered && activeCategory === 'all' }
    : loading || categoriesLoading ? undefined
      : selected ? categoryPage(selected, !filtered && products.some(isPublicProduct)) : null;
  useStoreSeo(page);
  const sortOption = searchParams.get('sort') || 'relevance';
  const priceRange = searchParams.get('priceRange') || null;
  const minRating = searchParams.get('rating') ? parseInt(searchParams.get('rating'), 10) : null;
  const inStock = searchParams.get('stock') === 'true';
  const activeBrand = searchParams.get('brand') || '';

  // Brand facets from backend
  const [facets, setFacets] = useState({ brands: [] });

  // Search input state
  const [searchQuery, setSearchQuery] = useState(q);

  // Search quality states
  const [activeIntent, setActiveIntent] = useState(null);
  const [didYouMean, setDidYouMean] = useState(null);
  const [trending, setTrending] = useState([]);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    let isCurrentRequest = true;
    setCategoriesLoading(true);
    setCategoriesError(false);
    getStoreCategories().then((categories) => {
      if (!isCurrentRequest) return;
      setCategoryTabs([ALL_TAB, ...categories.map((category) => ({
        id: category.category_id,
        name: category.category_name,
        slug: category.category_slug,
        ...category,
      }))]);
    }).catch((err) => {
      if (!isCurrentRequest) return;
      console.error('Could not load kirana categories:', err.message);
      setCategoriesError(true);
    }).finally(() => {
      if (isCurrentRequest) setCategoriesLoading(false);
    });
    return () => { isCurrentRequest = false; };
  }, [categoryRetryCount]);

  // Mobile drawer states
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileSortOpen, setMobileSortOpen] = useState(false);
  const openMobileSort = useCallback(() => {
    setMobileFiltersOpen(false);
    setMobileSortOpen(true);
  }, []);

  useEffect(() => {
    if (!mobileFiltersOpen) return undefined;
    const focusTimer = window.setTimeout(() => {
      document.querySelector('.filter-sidebar--open .filter-sidebar__mobile-close')?.focus();
    }, 50);
    return () => window.clearTimeout(focusTimer);
  }, [mobileFiltersOpen]);

  // Sync input value with URL param (handles browser back/forward)
  useEffect(() => {
    setSearchQuery(q);
  }, [q]);

  // Debounced URL sync for search input
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery !== q) {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev);
          if (searchQuery.trim()) {
            next.set('q', searchQuery.trim());
          } else {
            next.delete('q');
          }
          next.delete('page');
          return next;
        });
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery, q, setSearchParams]);

  // URL setter wrappers with telemetry logging
  const setPriceRange = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val) {
        next.set('priceRange', val);
        trackEvent('filter_applied', { metadata: { filter: 'priceRange', value: val } });
      } else {
        next.delete('priceRange');
        trackEvent('filter_cleared', { metadata: { filter: 'priceRange' } });
      }
      next.delete('page');
      return next;
    });
  }, [setSearchParams, trackEvent]);

  const setMinRating = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val != null) {
        next.set('rating', String(val));
        trackEvent('filter_applied', { metadata: { filter: 'rating', value: String(val) } });
      } else {
        next.delete('rating');
        trackEvent('filter_cleared', { metadata: { filter: 'rating' } });
      }
      next.delete('page');
      return next;
    });
  }, [setSearchParams, trackEvent]);

  const setInStock = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val) {
        next.set('stock', 'true');
        trackEvent('filter_applied', { metadata: { filter: 'stock', value: 'true' } });
      } else {
        next.delete('stock');
        trackEvent('filter_cleared', { metadata: { filter: 'stock' } });
      }
      next.delete('page');
      return next;
    });
  }, [setSearchParams, trackEvent]);

  const setActiveCategory = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val && val !== 'all') {
        next.set('category', val);
        trackEvent('filter_applied', { metadata: { filter: 'category', value: val } });
      } else {
        next.delete('category');
        trackEvent('filter_cleared', { metadata: { filter: 'category' } });
      }
      next.delete('page');
      return next;
    });
  }, [setSearchParams, trackEvent]);

  const setBrand = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val) {
        next.set('brand', val);
        trackEvent('filter_applied', { metadata: { filter: 'brand', value: val } });
      } else {
        next.delete('brand');
        trackEvent('filter_cleared', { metadata: { filter: 'brand' } });
      }
      next.delete('page');
      return next;
    });
  }, [setSearchParams, trackEvent]);

  const setSortOption = useCallback((val) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (val) {
        next.set('sort', val);
        trackEvent('sort_changed', { metadata: { sort: val } });
      } else {
        next.delete('sort');
      }
      return next;
    });
  }, [setSearchParams, trackEvent]);

  const handleClearAll = useCallback(() => {
    // Keep search query q, clear other filters
    setSearchParams((prev) => {
      const next = new URLSearchParams();
      const currentQ = prev.get('q');
      if (currentQ) {
        next.set('q', currentQ);
      }
      return next;
    });
    trackEvent('filter_cleared', { metadata: { clear_all: true } });
  }, [setSearchParams, trackEvent]);

  const [showFiltersSidebar, setShowFiltersSidebar] = useState(() => {
    return typeof window === 'undefined' ? false : readSidebarPreference();
  });

  // Per-card loading state (keyed by product_id)
  const [addingProductId, setAddingProductId] = useState(null);

  // Persist desktop filter sidebar preference.
  useEffect(() => {
    try { window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(!showFiltersSidebar)); } catch { /* Sidebar preference is optional. */ }
  }, [showFiltersSidebar]);

  // Ref to cancel in-flight Axios requests
  const abortControllerRef = useRef(null);

  // ── Fetch products ────────────────────────────────────────────────────────
  const fetchProducts = useCallback(async (paramsObj) => {
    setLoading(true);
    setError(null);

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      // The customer catalog starts at 15 products and is planned for 30–50.
      // The API defaults to 10, which silently hid five current products.
      const data = await getProducts({ ...paramsObj, storefront: 'kirana', limit: 50 }, { signal: controller.signal });
      const productList = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
          ? data.items
          : Array.isArray(data?.products)
            ? data.products
            : null;
      if (!productList || productList.some((product) => !product
        || typeof product !== 'object'
        || product.product_id == null
        || !(typeof product.product_name === 'string' || typeof product.product_name_mr === 'string')
        || !Number.isFinite(Number(product.selling_price)))) {
        throw new Error('The product catalogue response was invalid.');
      }
      setProducts(productList);
      const nextCount = Number(data?.total_count);
      setTotalCount(Number.isFinite(nextCount) && nextCount >= 0 ? nextCount : productList.length);
      setFacets({
        brands: Array.isArray(data?.facets?.brands)
          ? data.facets.brands.filter((brand) => brand && typeof brand.name === 'string' && Number.isFinite(Number(brand.count)))
          : [],
      });
      setActiveIntent(data?.intentOverride && typeof data.intentOverride === 'object' ? data.intentOverride : null);
      setDidYouMean(typeof data?.didYouMean === 'string' ? data.didYouMean : null);
      setTrending(Array.isArray(data?.trending)
        ? data.trending.filter((product) => product && typeof product === 'object' && product.product_id != null && Number.isFinite(Number(product.selling_price)))
        : []);

      // Telemetry: search_used (when query returns successfully)
      if (paramsObj.q) {
        trackEvent('search_used', {
          metadata: { query: paramsObj.q }
        });
      }

      // Telemetry: no_results_viewed
      if (paramsObj.q && productList.length === 0) {
        trackEvent('no_results_viewed', {
          metadata: {
            query: paramsObj.q,
            filters: {
              category: paramsObj.category,
              brand: paramsObj.brand,
              rating: paramsObj.rating,
              stock: paramsObj.stock
            }
          }
        });
      }
    } catch (err) {
      if (err.name === 'CanceledError' || err.name === 'AbortError' || err.message === 'canceled') {
        return;
      }
      setError(t('productsLoadError'));
      setActiveIntent(null);
      setDidYouMean(null);
      setTrending([]);
      setTotalCount(0);
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  }, [trackEvent, t]);

  // Fetch when parameters change
  useEffect(() => {
    const paramsObj = {
      q,
      category: activeCategory,
      sort: sortOption,
      brand: activeBrand || undefined,
      minPrice: priceRange === '50-100' ? 50 : priceRange === '100+' ? 100 : priceRange === 'under500' ? 0 : priceRange === '500-2000' ? 500 : priceRange === '2000-5000' ? 2000 : priceRange === '5000+' ? 5000 : undefined,
      maxPrice: priceRange === 'under50' ? 49.99 : priceRange === '50-100' ? 99.99 : priceRange === 'under500' ? 500 : priceRange === '500-2000' ? 2000 : priceRange === '2000-5000' ? 5000 : undefined,
      rating: minRating || undefined,
      stock: inStock ? 'true' : undefined
    };
    fetchProducts(paramsObj);
  }, [q, activeCategory, sortOption, activeBrand, priceRange, minRating, inStock, fetchProducts]);

  // ── Hydrate cart id for authenticated users ───────────────────────────────
  useEffect(() => {
    if (!isAuthenticated || cartId) return;
    getCarts()
      .then((data) => {
        const carts = Array.isArray(data) ? data : data.carts ?? [];
        const active = carts.find((c) => c.status === 'active');
        if (active) setCartId(active.cart_id);
      })
      .catch(() => { /* non-critical */ });
  }, [isAuthenticated, cartId, setCartId]);

  // ── Scroll position memory tracking and restoration ─────────────────────
  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    try { sessionStorage.removeItem('homeScrollPosition'); } catch { /* Scroll restoration is optional. */ }
  }, [q, activeCategory, activeBrand, priceRange, minRating, inStock]);

  useEffect(() => {
    const handleScroll = () => {
      try { sessionStorage.setItem('homeScrollPosition', window.scrollY.toString()); } catch { /* Scroll restoration is optional. */ }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!loading) {
      const savedScroll = readHomeScrollPosition();
      if (savedScroll != null) {
        setTimeout(() => {
          window.scrollTo({ top: savedScroll, behavior: 'auto' });
        }, 50);
      }
    }
  }, [loading]);

  // ── Derived: active filters count ────────────────────────────────────────
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (priceRange) count++;
    if (minRating != null) count++;
    if (inStock) count++;
    if (activeBrand) count += activeBrand.split(',').length;
    if (activeCategory && activeCategory !== 'all') count += activeCategory.split(',').length;
    return count;
  }, [priceRange, minRating, inStock, activeBrand, activeCategory]);

  // Server-side filtered products list
  const filteredProducts = products;

  // ── Add to cart ───────────────────────────────────────────────────────────
  const handleAddToCart = useCallback(async (product) => {
    if (!isAuthenticated) {
      setAddingProductId(product.product_id);
      try {
        const detail = await getProduct(product.product_id);
        const active = detail.variants?.filter(v => v.status === 'active' && Number(v.available_stock) > 0);
        addGuest(detail, product.variant_id ? active?.find(v=>v.variant_id===product.variant_id) : active?.find(v=>Number(v.is_default)===1) || active?.[0], 1);
        showToast('success', product.product_name + ' ✓');
      } catch (err) {
        showToast('error', err.message);
        return false;
      } finally {
        setAddingProductId(null);
      }
      return;
    }

    setAddingProductId(product.product_id);
    try {
      let activeCartId = cartId;
      if (!activeCartId) {
        const newCart = await createCart();
        activeCartId = newCart.cart_id ?? newCart.id;
        setCartId(activeCartId);
      }
      await addCartItem({ cart_id: activeCartId, product_id: product.product_id, variant_id: product.variant_id, quantity: 1 });
      incrementCount(1);
      showToast('success', product.product_name + ' ✓');

      // Telemetry: add_to_cart
      trackEvent('add_to_cart', {
        productId: product.product_id,
        categoryId: product.category_id,
        metadata: { quantity: 1 }
      });
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to add item to cart.'));
      return false;
    } finally {
      setAddingProductId(null);
    }
  }, [isAuthenticated, cartId, setCartId, incrementCount, showToast, trackEvent]);

  // Derived empty states helpers
  const hasActiveFilters = useMemo(() => {
    return !!(priceRange || minRating || inStock || activeBrand || (activeCategory && activeCategory !== 'all'));
  }, [priceRange, minRating, inStock, activeBrand, activeCategory]);

  const hasActiveSearch = useMemo(() => {
    return !!q.trim();
  }, [q]);

  const visibleCategoryTabs = categoryTabs;
  const toggleCategory = slug => setActiveCategory(slug === 'all' ? 'all' : toggleValue(activeCategory === 'all' ? '' : activeCategory, slug) || 'all');
  const toggleBrand = name => setBrand(toggleValue(activeBrand, name));
  const browsing = hasActiveFilters || hasActiveSearch || sortOption !== 'relevance';

  return (
    <PageLayout>
      {/* Hero is full-bleed — hidden when any filter/search is active */}
      <h1 className="sr-only">{activeCategory !== 'all' && selected ? selected.name : STORE.name} · Kashele</h1>

      <DiscoveryBar
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        categories={visibleCategoryTabs}
        categoriesLoading={categoriesLoading}
        categoriesError={categoriesError}
        onRetryCategories={() => setCategoryRetryCount((count) => count + 1)}
        activeCategory={activeCategory}
        setActiveCategory={toggleCategory}
        isFiltersOpen={mobileFiltersOpen || (window.innerWidth > 992 && showFiltersSidebar)}
        isSortOpen={mobileSortOpen}
        activeFiltersCount={activeFiltersCount}
        onToggleFilters={() => {
          if (window.innerWidth <= 992) {
            setMobileFiltersOpen((open) => !open);
          } else {
            setShowFiltersSidebar((prev) => !prev);
          }
        }}
        onOpenSort={openMobileSort}
      />

      <div className="container">
        {!browsing && isAuthenticated && <button className="shop-shortcut" onClick={()=>navigate('/shopping')}>{language==='mr'?'पुन्हा खरेदी · आवडत्या वस्तू · याद्या':language==='hi'?'फिर से खरीदें · पसंदीदा · सूचियाँ':'Buy again · Favourites · Lists'}  →</button>}
        {browsing ? (
          <div className="result-heading">
            <button type="button" onClick={() => {setSearchQuery(''); navigate('/');}}>
              ← {language==='mr'?'मुख्यपृष्ठ':language==='hi'?'होम':'Home'}
            </button>
            <h2>{q ? (language==='mr'?'शोध परिणाम':language==='hi'?'खोज के नतीजे':'Search results') + ' · ' + q
              : (language==='mr'?'निवडलेल्या वस्तू':language==='hi'?'चुने हुए उत्पाद':'Filtered products')}</h2>
          </div>
        ) : !loading && !error && <StoreHighlights products={products} />}
        <div className={`home-layout ${showFiltersSidebar ? 'home-layout--with-sidebar' : ''}`}>
          {/* Filter Sidebar */}
          <FilterSidebar
            desktopVisible={showFiltersSidebar}
            priceRange={priceRange}
            onPriceRangeChange={setPriceRange}
            minRating={minRating}
            onRatingChange={setMinRating}
            inStock={inStock}
            onInStockChange={setInStock}
            onClearAll={handleClearAll}
            isOpen={mobileFiltersOpen}
            onClose={() => setMobileFiltersOpen(false)}
            onOpenSort={openMobileSort}
            
            categories={visibleCategoryTabs.filter(c => c.slug !== 'all')}
            activeCategory={activeCategory}
            onCategoryChange={toggleCategory}
            brands={facets.brands}
            activeBrand={activeBrand}
            onBrandChange={toggleBrand}
            loadingFacets={loading}
          />

          {/* Main content area */}
          <div className="home-layout__main">
            {/* Sort bar above grid */}
            {!browsing && <h2 id="catalogue">{t('products')}</h2>}
            <div className="home-sort-bar">
              {!loading && totalCount > 0 && (
                <p className="home-sort-bar__count" aria-live="polite">
                  {q.trim() !== ''
                    ? t('showingResults').replace('{count}', totalCount).replace('{query}', q)
                    : t('showingProducts').replace('{count}', totalCount)}
                </p>
              )}
              
              {/* Desktop Sort Wrapper */}
              <div className="home-sort-bar__select-wrap">
                <label htmlFor="home-sort-select" className="home-sort-bar__label">{t('sort')}</label>
                <select
                  id="home-sort-select"
                  className="home-sort-bar__select"
                  value={sortOption}
                  onChange={(e) => setSortOption(e.target.value)}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{t(opt.labelKey)}</option>
                  ))}
                </select>
              </div>

              {/* Mobile Sort Button (>= 44px target) */}
              <button
                type="button"
                className="home-sort-bar__mobile-btn"
                onClick={() => {
                  setMobileFiltersOpen(false);
                  setMobileSortOpen(true);
                }}
              >
                {t('sortBy')}: {t(SORT_OPTIONS.find(o => o.value === sortOption)?.labelKey || 'relevance')}
              </button>
            </div>

            {/* Active Chips Row */}
            <ActiveChips categories={categoryTabs} activeCategory={activeCategory} setSearchParams={setSearchParams} clearAllFilters={handleClearAll} />

            {/* Search Intent Notification Banner */}
            {activeIntent && (
              <div className="search-intent-banner">
                <svg className="search-intent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                <span>
                  {activeIntent.sortApplied === 'price_asc' && "Sorted by Price: Low to High based on your search."}
                  {activeIntent.sortApplied === 'rating_desc' && "Sorted by Rating: High to Low based on your search."}
                  {activeIntent.sortApplied === 'popularity' && "Sorted by Popularity based on your search."}
                </span>
              </div>
            )}

            <ProductGrid
              products={filteredProducts}
              loading={loading}
              error={error}
              onRetry={fetchProducts}
              onAddToCart={handleAddToCart}
              addingProductId={addingProductId}
              onClearFilters={handleClearAll}
              activeCategory={activeCategory}
              hasActiveFilters={hasActiveFilters}
              hasActiveSearch={hasActiveSearch}
              didYouMean={didYouMean}
              trending={trending}
              onSearch={setSearchQuery}
            />
          </div>
        </div>
      </div>

      <MobileSortSheet
        isOpen={mobileSortOpen}
        currentSort={sortOption}
        onSortChange={setSortOption}
        onClose={() => setMobileSortOpen(false)}
      />

    </PageLayout>
  );
}
