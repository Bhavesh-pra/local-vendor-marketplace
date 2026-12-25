import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useLanguage } from '../../../context/useLanguage.js';
import './index.css';

const PRICE_LABELS = {
  under50: 'below50', '50-100':'between50and100', '100+':'above100',
  'under500': 'under500',
  '500-2000': 'range5002000',
  '2000-5000': 'range20005000',
  '5000+': 'over5000',
};

export function ActiveChips({ categories, activeCategory, setSearchParams, clearAllFilters }) {
  const [searchParams] = useSearchParams();
  const { t, tCategory } = useLanguage();
  const brand = searchParams.get('brand') || '';
  const priceRange = searchParams.get('priceRange') || '';
  const rating = searchParams.get('rating') || '';
  const inStock = searchParams.get('stock') === 'true';

  const chips = useMemo(() => {
    const list = [];

    for (const slug of activeCategory.split(',').filter(value => value !== 'all')) {
      const category = categories.find(item => item.slug === slug);
      list.push({ id: 'category', value: slug, label: tCategory(category?.name || slug, slug) });
    }
    for (const value of brand.split(',').filter(Boolean)) {
      list.push({ id: 'brand', value, label: t('brand') + ' · ' + value });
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
  }, [categories, activeCategory, brand, priceRange, rating, inStock, t, tCategory]);

  const removeFilter = ({ id, value }) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      const rest = value && next.get(id)?.split(',').filter(item => item !== value);
      if (rest?.length) next.set(id, rest.join(','));
      else next.delete(id);
      next.delete('page');
      return next;
    });
  };

  if (chips.length === 0) return null;

  return (
    <div className="active-chips" aria-label={t('activeFilters')}>
      <div className="active-chips__scroll-container">
        {chips.map(chip => (
          <div key={chip.id + (chip.value || '')} className="active-chips__chip">
            <span className="active-chips__chip-label">{chip.label}</span>
            <button
              type="button"
              className="active-chips__chip-remove-btn"
              onClick={() => removeFilter(chip)}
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
