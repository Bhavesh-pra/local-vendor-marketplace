import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

const PRICE_LABELS = {
  'under500': 'under500',
  '500-2000': 'range5002000',
  '2000-5000': 'range20005000',
  '5000+': 'over5000',
};

export function ActiveChips() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, tCategory } = useLanguage();

  const activeCategory = searchParams.get('category') || 'all';
  const brand = searchParams.get('brand') || '';
  const priceRange = searchParams.get('priceRange') || '';
  const rating = searchParams.get('rating') || '';
  const inStock = searchParams.get('stock') === 'true';

  const chips = useMemo(() => {
    const list = [];

    if (activeCategory !== 'all') {
      list.push({
        id: 'category',
        label: tCategory(activeCategory, activeCategory),
      });
    }

    if (brand) {
      list.push({
        id: 'brand',
        label: `${t('brand')}: ${brand}`,
      });
    }

    if (priceRange && PRICE_LABELS[priceRange]) {
      list.push({
        id: 'priceRange',
        label: t(PRICE_LABELS[priceRange]),
      });
    }

    if (rating) {
      list.push({
        id: 'rating',
        label: `${rating}★ ${t('rating3').slice(2)}`,
      });
    }

    if (inStock) {
      list.push({
        id: 'stock',
        label: t('inStockOnly'),
      });
    }

    return list;
  }, [activeCategory, brand, priceRange, rating, inStock, t, tCategory]);

  const removeFilter = (id) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete(id);
      next.delete('page'); // Reset to page 1 on filter changes
      return next;
    });
  };

  const clearAllFilters = () => {
    setSearchParams(prev => {
      const next = new URLSearchParams();
      const q = prev.get('q');
      if (q) {
        next.set('q', q);
      }
      return next;
    });
  };

  if (chips.length === 0) return null;

  return (
    <div className="active-chips" aria-label={t('activeFilters')}>
      <div className="active-chips__scroll-container">
        {chips.map(chip => (
          <div key={chip.id} className="active-chips__chip">
            <span className="active-chips__chip-label">{chip.label}</span>
            <button
              type="button"
              className="active-chips__chip-remove-btn"
              onClick={() => removeFilter(chip.id)}
              aria-label={t('removeFilter').replace('{label}', chip.label)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="active-chips__clear-all-btn"
          onClick={clearAllFilters}
        >
          {t('clearFilters')}
        </button>
      </div>
    </div>
  );
}
