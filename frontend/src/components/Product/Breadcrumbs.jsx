import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { categoryPath } from '../../lib/seo.js';
import { useLanguage } from '../../context/useLanguage.js';
import './Breadcrumbs.css';

export default function Breadcrumbs({ category, categorySlug, productName }) {
  const { t, tCategory } = useLanguage();
  return (
    <nav aria-label={t('breadcrumb')} className="breadcrumbs-container">
      <ol className="breadcrumbs-list">
        <li className="breadcrumbs-item">
          <Link to="/" className="breadcrumbs-link">{t('home')}</Link>
        </li>
        <li className="breadcrumbs-separator" aria-hidden="true">
          <ChevronRight size={14} strokeWidth={2} />
        </li>
        {category && (
          <>
            <li className="breadcrumbs-item">
              {categorySlug ? (
                <Link className="breadcrumbs-link" to={categoryPath(categorySlug)}>
                  {tCategory(category, categorySlug)}
                </Link>
              ) : (
                <span className="breadcrumbs-text">{tCategory(category, categorySlug)}</span>
              )}
            </li>
            <li className="breadcrumbs-separator" aria-hidden="true">
              <ChevronRight size={14} strokeWidth={2} />
            </li>
          </>
        )}
        <li className="breadcrumbs-item active" aria-current="page">
          <span className="breadcrumbs-text-active">{productName}</span>
        </li>
      </ol>
    </nav>
  );
}
