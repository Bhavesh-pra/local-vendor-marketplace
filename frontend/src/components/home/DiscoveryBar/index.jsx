import { useState, useEffect, useRef } from 'react';
import { Search, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { getProductSuggestions } from '../../../services/productService.js';
import { useTelemetry } from '../../../hooks/useTelemetry.js';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

const readRecentSearches = () => {
  try {
    const value = JSON.parse(localStorage.getItem('recentSearches') || '[]');
    return Array.isArray(value)
      ? value.filter((term) => typeof term === 'string' && term.trim()).slice(0, 5)
      : [];
  } catch {
    try { localStorage.removeItem('recentSearches'); } catch { /* Storage may be unavailable in private mode. */ }
    return [];
  }
};

const writeRecentSearches = (searches) => {
  try { localStorage.setItem('recentSearches', JSON.stringify(searches)); } catch { /* Search history is optional. */ }
};

/**
 * DiscoveryBar — cohesive shop control panel containing Search, Sort, Category Chips, and Product Count.
 *
 * @param {string} searchQuery
 * @param {Function} setSearchQuery
 * @param {{ id: number, name: string, slug: string }[]} categories
 * @param {string} activeCategory
 * @param {Function} setActiveCategory
 * @param {string} sortOption
 * @param {Function} setSortOption
 * @param {number|null} resultCount
 */
export function DiscoveryBar({
  searchQuery,
  setSearchQuery,
  categories = [],
  categoriesLoading = false,
  categoriesError = false,
  onRetryCategories,
  activeCategory,
  setActiveCategory,
  resultCount,
  isFiltersOpen,
  isSortOpen = false,
  activeFiltersCount = 0,
  onToggleFilters,
  onOpenSort,
}) {
  const { trackEvent } = useTelemetry();
  const { t, tCategory } = useLanguage();
  const sentinelRef = useRef(null);
  const containerRef = useRef(null);
  const suggestionsAbortRef = useRef(null);
  const [isSticky, setIsSticky] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(72);
  const searchInputRef = useRef(null);
  
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [recentSearches, setRecentSearches] = useState([]);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);

  // Reset index when suggestions or searchQuery changes
  useEffect(() => {
    setActiveSuggestionIndex(-1);
  }, [suggestions, searchQuery]);

  // Dynamically resolve `--header-height` token from CSS variables to avoid hardcoded offsets
  useEffect(() => {
    const rawVal = getComputedStyle(document.documentElement).getPropertyValue('--header-height');
    const parsed = parseFloat(rawVal);
    if (!isNaN(parsed) && parsed > 0) {
      setHeaderHeight(parsed);
    }
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsSticky(!entry.isIntersecting);
      },
      {
        rootMargin: `-${headerHeight}px 0px 0px 0px`,
      }
    );

    const currentSentinel = sentinelRef.current;
    if (currentSentinel) {
      observer.observe(currentSentinel);
    }

    return () => {
      if (currentSentinel) {
        observer.unobserve(currentSentinel);
      }
    };
  }, [headerHeight]);

  // Load recent searches from localStorage
  useEffect(() => {
    setRecentSearches(readRecentSearches());
  }, [showSuggestions]);

  // Debounced search suggestions fetch
  useEffect(() => {
    if (!searchQuery || searchQuery.trim().length < 3) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      if (suggestionsAbortRef.current) {
        suggestionsAbortRef.current.abort();
      }

      const controller = new AbortController();
      suggestionsAbortRef.current = controller;
      setSuggestionsLoading(true);

      try {
        const data = await getProductSuggestions(searchQuery, { signal: controller.signal });
        setSuggestions(Array.isArray(data)
          ? data.filter((suggestion) => typeof suggestion === 'string' && suggestion.trim())
          : []);
      } catch (err) {
        if (err.name === 'CanceledError' || err.name === 'AbortError' || err.message === 'canceled') {
          return;
        }
        setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false);
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      if (suggestionsAbortRef.current) {
        suggestionsAbortRef.current.abort();
      }
      setSuggestionsLoading(false);
    };
  }, [searchQuery]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const saveRecentSearch = (term) => {
    if (!term || !term.trim()) return;
    const clean = term.trim();
    const stored = readRecentSearches();
    const updated = [clean, ...stored.filter(x => x !== clean)].slice(0, 5);
    writeRecentSearches(updated);
    setRecentSearches(updated);
  };

  const handleSuggestionClick = (term) => {
    setSearchQuery(term);
    saveRecentSearch(term);
    setShowSuggestions(false);
    trackEvent('search_suggestion_click', {
      metadata: { query: term }
    });
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setShowSuggestions(false);
    requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
  };

  const handleClearRecent = (e) => {
    e.stopPropagation();
    try { localStorage.removeItem('recentSearches'); } catch { /* Search history is optional. */ }
    setRecentSearches([]);
  };

  const handleKeyDown = (e) => {
    const currentList = searchQuery.trim().length >= 3 ? suggestions : recentSearches;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestionIndex((prev) => 
        prev < currentList.length - 1 ? prev + 1 : prev
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestionIndex((prev) => (prev > -1 ? prev - 1 : -1));
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
      e.target.blur();
    } else if (e.key === 'Enter') {
      if (activeSuggestionIndex >= 0 && activeSuggestionIndex < currentList.length) {
        e.preventDefault();
        handleSuggestionClick(currentList[activeSuggestionIndex]);
      } else {
        saveRecentSearch(searchQuery);
        setShowSuggestions(false);
      }
    }
  };

  const visibleSuggestions = searchQuery.trim().length >= 3 ? suggestions : recentSearches;
  const hasSuggestionList = showSuggestions && visibleSuggestions.length > 0;
  const hasSuggestionPopup = hasSuggestionList || (showSuggestions && searchQuery.trim().length >= 3 && suggestionsLoading);
  const activeSuggestionId = hasSuggestionList
    && activeSuggestionIndex >= 0
    && activeSuggestionIndex < visibleSuggestions.length
    ? `discovery-suggestion-${activeSuggestionIndex}`
    : undefined;

  return (
    <section className="discovery-bar" aria-label={t('productSearchControls')}>
      {/* Sentinel for sticky detection */}
      <div ref={sentinelRef} className="discovery-bar__sentinel" />

      {/* Sticky Row Wrapper */}
      <div className={`discovery-bar__sticky-row-wrapper ${isSticky ? 'discovery-bar__sticky-row-wrapper--sticky' : ''}`}>
        <div className="discovery-bar__container">
          <div className={`discovery-bar__search-sort-row ${categoriesError ? 'discovery-bar__search-sort-row--category-error' : ''}`}>
            
            {/* Search Input Box */}
            <div ref={containerRef} className="discovery-bar__search-container">
              <Search className="discovery-bar__search-icon" size={18} aria-hidden="true" />
              <input
                id="discovery-search"
                ref={searchInputRef}
                type="search"
                className="discovery-bar__search-input"
                name="q"
                placeholder={t('searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setShowSuggestions(true)}
                onKeyDown={handleKeyDown}
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
                inputMode="search"
                aria-autocomplete="list"
                aria-expanded={hasSuggestionPopup}
                aria-busy={suggestionsLoading}
                aria-controls={hasSuggestionList ? 'discovery-suggestions-list' : undefined}
                aria-activedescendant={activeSuggestionId}
                aria-label={t('searchProducts')}
              />
              {searchQuery && (
                <button
                  className="discovery-bar__search-clear"
                  onClick={handleClearSearch}
                  aria-label={t('clearSearch')}
                  type="button"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}

              {/* Suggestions / Recent Searches Dropdown */}
              {showSuggestions && (
                ((searchQuery.trim().length >= 3 && (suggestionsLoading || suggestions.length > 0)) ||
                 (searchQuery.trim().length < 3 && recentSearches.length > 0)) && (
                  <div className="discovery-bar__suggestions-dropdown">
                    {searchQuery.trim().length >= 3 ? (
                      suggestionsLoading ? (
                        <div className="discovery-bar__suggestions-status" role="status">{t('loadingSuggestions')}</div>
                      ) : (
                        <ul id="discovery-suggestions-list" className="discovery-bar__suggestions-list" role="listbox">
                          {suggestions.map((sug, idx) => (
                            <li
                              id={`discovery-suggestion-${idx}`}
                              key={idx}
                              className={`discovery-bar__suggestion-item ${activeSuggestionIndex === idx ? 'discovery-bar__suggestion-item--active' : ''}`}
                              role="option"
                              aria-selected={activeSuggestionIndex === idx ? 'true' : 'false'}
                              onClick={() => handleSuggestionClick(sug)}
                            >
                              <Search size={14} aria-hidden="true" style={{ opacity: 0.5 }} />
                              <span>{sug}</span>
                            </li>
                          ))}
                        </ul>
                      )
                    ) : (
                      <>
                        <div className="discovery-bar__suggestions-header">
                          <span>{t('recentSearches')}</span>
                          <button
                            type="button"
                            className="discovery-bar__clear-searches-btn"
                            onClick={handleClearRecent}
                          >
                            {t('clear')}
                          </button>
                        </div>
                        <ul id="discovery-suggestions-list" className="discovery-bar__suggestions-list" role="listbox">
                          {recentSearches.map((sug, idx) => (
                            <li
                              id={`discovery-suggestion-${idx}`}
                              key={idx}
                              className={`discovery-bar__suggestion-item ${activeSuggestionIndex === idx ? 'discovery-bar__suggestion-item--active' : ''}`}
                              role="option"
                              aria-selected={activeSuggestionIndex === idx ? 'true' : 'false'}
                              onClick={() => handleSuggestionClick(sug)}
                            >
                              <Search size={14} aria-hidden="true" style={{ opacity: 0.3 }} />
                              <span>{sug}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                )
              )}
            </div>

            {/* Categories Dropdown */}
            <div className="discovery-bar__sort-container">
              <select
                id="discovery-category-select"
                className="discovery-bar__sort-select"
                value={activeCategory}
                onChange={(e) => setActiveCategory(e.target.value)}
                aria-label={t('filterByCategory')}
                aria-busy={categoriesLoading}
                aria-describedby={categoriesError ? 'discovery-category-error' : undefined}
                disabled={categoriesLoading || categoriesError}
              >
                {categoriesLoading ? (
                  <option value="all">{t('loadingCategories')}</option>
                ) : categories.map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {tCategory(cat.name, cat.slug)}
                  </option>
                ))}
              </select>
              <ChevronDown className="discovery-bar__sort-chevron" size={16} aria-hidden="true" />
            </div>
            {categoriesError && (
              <div className="discovery-bar__category-error" id="discovery-category-error" role="alert">
                <span>{t('categoriesLoadError')}</span>
                <button type="button" onClick={onRetryCategories}>{t('tryAgain')}</button>
              </div>
            )}

            {/* Filters Toggle Button */}
            {onToggleFilters && (
              <button
                className={`discovery-bar__toggle-sidebar-btn ${isFiltersOpen ? 'discovery-bar__toggle-sidebar-btn--active' : ''}`}
                onClick={onToggleFilters}
                aria-label={isFiltersOpen ? t('hideFilters') : t('showFilters')}
                aria-expanded={isFiltersOpen}
                aria-controls="mobile-filter-drawer"
                type="button"
              >
                <SlidersHorizontal size={18} aria-hidden="true" />
                <span className="discovery-bar__toggle-label">
                  {isFiltersOpen ? t('hideFilters') : t('showFilters')}{activeFiltersCount > 0 ? ` (${activeFiltersCount})` : ''}
                </span>
              </button>
            )}

            {/* Mobile Sort Button */}
            {onOpenSort && (
              <button
                className="discovery-bar__mobile-sort-btn"
                onClick={onOpenSort}
                aria-label={t('openSort')}
                aria-expanded={isSortOpen}
                aria-controls="mobile-sort-sheet"
                type="button"
              >
                <SlidersHorizontal size={18} aria-hidden="true" style={{ transform: 'rotate(90deg)' }} />
              </button>
            )}

          </div>
        </div>
      </div>

      {/* Non-sticky Controls */}
      <div className="discovery-bar__container">
        {/* Product Count (Left aligned, natural casing) */}
        {resultCount > 0 && (
          <div className="discovery-bar__count" aria-live="polite" aria-atomic="true">
            {searchQuery.trim() !== '' ? (
              <>
                {t('showingResults').replace('{count}', resultCount).replace('{query}', searchQuery)}
              </>
            ) : (
              <>
                {t('showingProducts').replace('{count}', resultCount)}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
