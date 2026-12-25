import { useState, useEffect } from 'react';
import { SearchX, ShoppingBasket } from 'lucide-react';
import { ProductCard } from '../ProductCard/index.jsx';
import { ProductCardSkeleton } from '../ProductCardSkeleton/index.jsx';
import { ErrorState } from '../../ui/ErrorState/index.jsx';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

/**
 * ProductGrid — responsive grid of ProductCard or Skeleton components.
 */
export function ProductGrid({
  products,
  loading,
  error,
  onRetry,
  onAddToCart,
  addingProductId,
  onClearFilters,
  
  // Empty states metadata
  activeCategory = 'all',
  hasActiveFilters = false,
  hasActiveSearch = false,

  // Search Quality additions
  didYouMean = null,
  trending = [],
  onSearch = () => {},
}) {
  const [recentSearches, setRecentSearches] = useState([]);
  const { t, language } = useLanguage();

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('recentSearches') || '[]');
      setRecentSearches(stored.slice(0, 5));
    } catch {
      // Product grid analytics are best-effort and must not block browsing.
    }
  }, [products]);

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  if (loading) {
    return (
      <div className="product-grid" aria-label="Loading products" aria-busy="true">
        {Array.from({ length: 8 }, (_, idx) => {
          const isDesktopOnly = idx >= 6;
          return (
            <div
              key={idx}
              className={isDesktopOnly ? 'product-card-skeleton--desktop-only' : ''}
            >
              <ProductCardSkeleton />
            </div>
          );
        })}
      </div>
    );
  }

  if (!products || products.length === 0) {
    const isFiltered = hasActiveFilters || hasActiveSearch;
    const isCategorySelected = activeCategory && activeCategory !== 'all';

    if (isFiltered) {
      return (
        <div className="product-grid-empty">
          <SearchX size={40} className="product-grid-empty__icon" strokeWidth={1.5} />
          <h3 className="product-grid-empty__heading">{t('noProductsFound')}</h3>
          <p className="product-grid-empty__body">
            {hasActiveSearch && hasActiveFilters ? {
              en: 'No matches with these filters. Keep your search and check all groceries.',
              mr: 'या निवडीत वस्तू मिळाल्या नाहीत. हाच शब्द सर्व वस्तूंमध्ये शोधा.',
              hi: 'इन फ़िल्टर के साथ कुछ नहीं मिला। सभी सामान में यही शब्द खोजें।',
            }[language] : t('noProductsHint')}
          </p>

          {hasActiveSearch && hasActiveFilters && <button type="button"
            className="product-grid-empty__clear-btn" onClick={onClearFilters}>
            {{en:'Search without filters',mr:'फिल्टर काढून शोधा',hi:'फ़िल्टर हटाकर खोजें'}[language]}
          </button>}

          {/* Typo Correction Recovery Option */}
          {didYouMean && (
            <div className="empty-state__recovery-item empty-state__typo">
              <span>{t('didYouMean')} </span>
              <button
                type="button"
                className="empty-state__typo-link"
                onClick={() => onSearch(didYouMean)}
              >
                {didYouMean}
              </button>
            </div>
          )}

          {/* Popular Searches Recovery Option */}
          <div className="empty-state__recovery-item empty-state__popular">
            <h4 className="empty-state__recovery-title">{t('popularSearches')}</h4>
            <div className="empty-state__tags">
              {(language === 'mr' ? ['गव्हाचे पीठ', 'तांदूळ', 'साखर', 'चहा'] : language === 'hi' ? ['आटा','चावल','चीनी','चाय'] : ['Wheat flour','Rice','Sugar','Tea']).map(tag => (
                <button
                  key={tag}
                  type="button"
                  className="empty-state__tag-btn"
                  onClick={() => onSearch(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Recent Searches Recovery Option */}
          {recentSearches.length > 0 && (
            <div className="empty-state__recovery-item empty-state__recents">
            <h4 className="empty-state__recovery-title">{t('recentSearches')}</h4>
              <div className="empty-state__tags">
                {recentSearches.map(tag => (
                  <button
                    key={tag}
                    type="button"
                    className="empty-state__tag-btn empty-state__tag-btn--recent"
                    onClick={() => onSearch(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clear Filters Recovery Option */}
          {onClearFilters && !hasActiveSearch && (
            <button
              type="button"
              className="product-grid-empty__clear-btn"
              onClick={onClearFilters}
            >
              {t('clearFilters')}
            </button>
          )}

          {/* Trending Products Recovery Option */}
          {trending && trending.length > 0 && (
            <div className="empty-state__recovery-item empty-state__trending">
              <h4 className="empty-state__recovery-title">{t('trendingProducts')}</h4>
              <div className="empty-state__trending-grid">
                {trending.map(prod => (
                  <ProductCard
                    key={prod.product_id}
                    product={prod}
                    onAddToCart={onAddToCart}
                    isAdding={addingProductId === prod.product_id}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (isCategorySelected) {
      return (
        <div className="product-grid-empty">
          <SearchX size={40} className="product-grid-empty__icon" strokeWidth={1.5} />
          <h3 className="product-grid-empty__heading">{t('noProductsAvailable')}</h3>
          <p className="product-grid-empty__body">
            {t('emptyCategory')}
          </p>
          {onClearFilters && (
            <button
              type="button"
              className="product-grid-empty__clear-btn"
              onClick={onClearFilters}
            >
              {t('browseGroceries')}
            </button>
          )}
        </div>
      );
    }

    // Catalogue is empty
    return (
      <div className="product-grid-empty product-grid-empty--catalog">
        <ShoppingBasket size={32} className="product-grid-empty__icon" strokeWidth={1.5} />
        <h3 className="product-grid-empty__heading">{t('noGroceries')}</h3>
        <p className="product-grid-empty__body">
          {t('emptyCatalog')}
        </p>
      </div>
    );
  }

  return (
    <div className="product-grid" id="products">
      {products.map((product, index) => (
        <ProductCard
          eager={index === 0}
          key={product.product_id}
          product={product}
          onAddToCart={onAddToCart}
          isAdding={addingProductId === product.product_id}
        />
      ))}
    </div>
  );
}
