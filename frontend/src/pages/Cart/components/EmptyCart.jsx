import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { ROUTES } from '../../../constants/routes.js';
import { useLanguage } from '../../../context/useLanguage.js';
import './EmptyCart.css';

export function EmptyCart() {
  const { t } = useLanguage();
  return (
    <div className="empty-cart">
      <div className="empty-cart__content">
        <div className="empty-cart__icon-circle">
          <ShoppingBag size={24} className="empty-cart__icon" />
        </div>
        <h2 className="empty-cart__heading">{t('emptyCartHeading')}</h2>
        <p className="empty-cart__subtext">{t('emptyCartHint')}</p>
        <Link to={ROUTES.HOME} className="btn btn--primary empty-cart__cta">
          {t('browseGroceries')}
        </Link>
      </div>
    </div>
  );
}
