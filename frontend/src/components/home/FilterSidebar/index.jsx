import { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

const PRICE_OPTIONS = [
  { labelKey: 'under500', value: 'under500' },
  { labelKey: 'range5002000', value: '500-2000' },
  { labelKey: 'range20005000', value: '2000-5000' },
  { labelKey: 'over5000', value: '5000+' },
];

const RATING_OPTIONS = [
  { labelKey: 'rating4', value: 4 },
  { labelKey: 'rating3', value: 3 },
];

export function FilterSidebar({
  desktopVisible = true,
  priceRange,
  onPriceRangeChange,
  minRating,
  onRatingChange,
  inStock,
  onInStockChange,
  onClearAll,
  isOpen,
  onClose,
  onOpenSort,
  
  // Category & Brand Facets
  categories = [],
  activeCategory = 'all',
  onCategoryChange,
  brands = [],
  activeBrand = '',
  onBrandChange,
  loadingFacets = false,
  searchActive = false,
  searchProducts = [],
}) {
  const { t, tCategory } = useLanguage();
  const sidebarRef = useRef(null);
  const wasOpenRef = useRef(false);
  const returnFocusRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [openSections, setOpenSections] = useState({
    categories: true,
    brands: true,
    price: true,
    rating: true,
    availability: true,
  });

  const toggleSection = (key) => {
    setOpenSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const activeCount = [
    activeCategory !== 'all',
    activeBrand !== '',
    priceRange != null && priceRange !== '',
    minRating != null,
    inStock,
  ].filter(Boolean).length;

  const hasFilters = activeCount > 0;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    let focusTimer;
    if (!isOpen) {
      if (wasOpenRef.current) {
        focusTimer = window.setTimeout(() => returnFocusRef.current?.focus(), 0);
      }
      wasOpenRef.current = false;
      return () => window.clearTimeout(focusTimer);
    }

    if (!wasOpenRef.current) returnFocusRef.current = document.activeElement;
    wasOpenRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    focusTimer = window.setTimeout(() => sidebarRef.current?.querySelector('.filter-sidebar__mobile-close')?.focus(), 0);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(sidebarRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ) || []).filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!sidebarRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);
  const priceMatches = (range, price) => {
    if (range === 'under500') return price < 500;
    if (range === '500-2000') return price >= 500 && price < 2000;
    if (range === '2000-5000') return price >= 2000 && price < 5000;
    return price >= 5000;
  };
  const visiblePriceOptions = searchActive
    ? PRICE_OPTIONS.filter((option) => option.value === priceRange || searchProducts.some((product) => priceMatches(option.value, Number(product.selling_price || 0))))
    : PRICE_OPTIONS;
  const visibleRatingOptions = searchActive
    ? RATING_OPTIONS.filter((option) => option.value === minRating || searchProducts.some((product) => Number(product.average_rating || 0) >= option.value))
    : RATING_OPTIONS;

  const handleCategoryClick = (slug) => {
    onCategoryChange(activeCategory === slug ? 'all' : slug);
  };

  const handleBrandClick = (brandName) => {
    onBrandChange(activeBrand === brandName ? '' : brandName);
  };

  return (
    <>
      {/* Mobile Backdrop */}
      <div
        className={`filter-sidebar-backdrop ${isOpen ? 'filter-sidebar-backdrop--visible' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        id="mobile-filter-drawer"
        ref={sidebarRef}
        className={`filter-sidebar ${isOpen ? 'filter-sidebar--open' : ''} ${desktopVisible ? '' : 'filter-sidebar--desktop-hidden'}`}
        role={isOpen ? 'dialog' : undefined}
        aria-modal={isOpen ? 'true' : undefined}
        aria-label={t('filters')}
      >
        {/* Header */}
        <div className="filter-sidebar__header">
          <div className="filter-sidebar__title-row">
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span className="filter-sidebar__title">{t('filters')}</span>
            {activeCount > 0 && (
              <span className="filter-sidebar__count-badge">{activeCount}</span>
            )}
          </div>
          <div className="filter-sidebar__header-actions">
            {isOpen && onOpenSort && (
              <button
                type="button"
                className="filter-sidebar__mobile-sort"
                onClick={onOpenSort}
                aria-label={t('sortBy')}
              >
                <ArrowDownUp size={16} aria-hidden="true" />
                <span>{t('sortBy')}</span>
              </button>
            )}
            {hasFilters && (
              <button
                type="button"
                className="filter-sidebar__clear-btn"
                onClick={onClearAll}
              >
                {t('clearAll')}
              </button>
            )}
            {/* Mobile close */}
            {isOpen && (
              <button
                type="button"
                className="filter-sidebar__mobile-close"
                onClick={onClose}
                aria-label={t('closeFilters')}
                autoFocus
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* ── Category Section ── */}
        {(categories.length > 0 || activeCategory !== 'all') && <div className="filter-sidebar__section">
          <button
            type="button"
            className="filter-sidebar__section-header"
            onClick={() => toggleSection('categories')}
            aria-expanded={openSections.categories}
          >
            <span>{t('category')}</span>
            <ChevronDown
              size={14}
              className={`filter-sidebar__chevron ${openSections.categories ? 'filter-sidebar__chevron--open' : ''}`}
            />
          </button>
          {openSections.categories && (
            <ul className="filter-sidebar__option-list">
              <li>
                <label className="filter-sidebar__option">
                  <input
                    type="radio"
                    name="category-filter"
                    className="filter-sidebar__radio"
                    checked={activeCategory === 'all'}
                    onChange={() => onCategoryChange('all')}
                  />
                  <span className="filter-sidebar__option-label">{t('allCategories')}</span>
                </label>
              </li>
              {categories.map((cat) => (
                <li key={cat.id}>
                  <label className="filter-sidebar__option">
                    <input
                      type="radio"
                      name="category-filter"
                      className="filter-sidebar__radio"
                      checked={activeCategory === cat.slug}
                      onChange={() => handleCategoryClick(cat.slug)}
                    />
                    <span className="filter-sidebar__option-label">{tCategory(cat.name, cat.slug)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>}

        {/* ── Brand Section ── */}
        {(loadingFacets || brands.length > 0 || activeBrand) && <div className="filter-sidebar__section">
          <button
            type="button"
            className="filter-sidebar__section-header"
            onClick={() => toggleSection('brands')}
            aria-expanded={openSections.brands}
          >
            <span>{t('brand')}</span>
            <ChevronDown
              size={14}
              className={`filter-sidebar__chevron ${openSections.brands ? 'filter-sidebar__chevron--open' : ''}`}
            />
          </button>
          {openSections.brands && (
            <>
              {loadingFacets ? (
                <div className="filter-sidebar__skeleton-wrapper" aria-label={t('loadingBrands')}>
                  <div className="filter-sidebar__skeleton-line shimmer" style={{ width: '85%', height: '14px', margin: '8px 0' }} />
                  <div className="filter-sidebar__skeleton-line shimmer" style={{ width: '65%', height: '14px', margin: '8px 0' }} />
                  <div className="filter-sidebar__skeleton-line shimmer" style={{ width: '75%', height: '14px', margin: '8px 0' }} />
                </div>
              ) : (
                <ul className="filter-sidebar__option-list">
                  {brands.map((br) => {
                    const isDisabled = br.count === 0;
                    return (
                      <li key={br.name}>
                        <label className={`filter-sidebar__option ${isDisabled ? 'filter-sidebar__option--disabled' : ''}`}>
                          <input
                            type="radio"
                            name="brand-filter"
                            className="filter-sidebar__radio"
                            checked={activeBrand === br.name}
                            onChange={() => handleBrandClick(br.name)}
                          />
                          <span className="filter-sidebar__option-label">
                            {br.name} <span className="filter-sidebar__facet-count">({br.count})</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>}

        {/* ── Price Section ── */}
        {(visiblePriceOptions.length > 0 || priceRange) && <div className="filter-sidebar__section">
          <button
            type="button"
            className="filter-sidebar__section-header"
            onClick={() => toggleSection('price')}
            aria-expanded={openSections.price}
          >
            <span>{t('price')}</span>
            <ChevronDown
              size={14}
              className={`filter-sidebar__chevron ${openSections.price ? 'filter-sidebar__chevron--open' : ''}`}
            />
          </button>
          {openSections.price && (
            <ul className="filter-sidebar__option-list">
              {visiblePriceOptions.map((opt) => (
                <li key={opt.value}>
                  <label className="filter-sidebar__option">
                    <input
                      type="radio"
                      name="price-range"
                      className="filter-sidebar__radio"
                      checked={priceRange === opt.value}
                      onChange={() =>
                        onPriceRangeChange(priceRange === opt.value ? null : opt.value)
                      }
                    />
                    <span className="filter-sidebar__option-label">{t(opt.labelKey)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>}

        {/* ── Rating Section ── */}
        {(visibleRatingOptions.length > 0 || minRating != null) && <div className="filter-sidebar__section">
          <button
            type="button"
            className="filter-sidebar__section-header"
            onClick={() => toggleSection('rating')}
            aria-expanded={openSections.rating}
          >
            <span>{t('rating')}</span>
            <ChevronDown
              size={14}
              className={`filter-sidebar__chevron ${openSections.rating ? 'filter-sidebar__chevron--open' : ''}`}
            />
          </button>
          {openSections.rating && (
            <ul className="filter-sidebar__option-list">
              {visibleRatingOptions.map((opt) => (
                <li key={opt.value}>
                  <label className="filter-sidebar__option">
                    <input
                      type="radio"
                      name="min-rating"
                      className="filter-sidebar__radio"
                      checked={minRating === opt.value}
                      onChange={() =>
                        onRatingChange(minRating === opt.value ? null : opt.value)
                      }
                    />
                    <span className="filter-sidebar__option-label">{t(opt.labelKey)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>}

        {/* ── Availability Section ── */}
        <div className="filter-sidebar__section">
          <button
            type="button"
            className="filter-sidebar__section-header"
            onClick={() => toggleSection('availability')}
            aria-expanded={openSections.availability}
          >
            <span>{t('availability')}</span>
            <ChevronDown
              size={14}
              className={`filter-sidebar__chevron ${openSections.availability ? 'filter-sidebar__chevron--open' : ''}`}
            />
          </button>
          {openSections.availability && (
            <ul className="filter-sidebar__option-list">
              <li>
                <label className="filter-sidebar__option">
                  <input
                    type="checkbox"
                    className="filter-sidebar__checkbox"
                    checked={inStock}
                    onChange={(e) => onInStockChange(e.target.checked)}
                  />
                  <span className="filter-sidebar__option-label">{t('inStockOnly')}</span>
                </label>
              </li>
            </ul>
          )}
        </div>

        {/* Footer */}
        {(hasFilters || isOpen) && (
          <div className="filter-sidebar__footer">
            {hasFilters && (
              <button
                type="button"
                className="filter-sidebar__clear-all-btn"
                onClick={onClearAll}
              >
                {t('clearFilters')}
              </button>
            )}
            {isOpen && (
              <button
                type="button"
                className="filter-sidebar__mobile-apply-btn"
                onClick={onClose}
              >
                {t('shopEssentials')}
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
