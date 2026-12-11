import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import { ROUTES } from '../../../constants/routes.js';
import { useLanguage } from '../../../context/useLanguage.js';
import './OrdersEmpty.css';

export default function OrdersEmpty() {
  const { t } = useLanguage();
  return (
    <div className="orders-empty fade-in">
      <div className="orders-empty__icon-wrap">
        <Package size={36} className="orders-empty__icon" />
      </div>
      <h3 className="orders-empty__title">{t('noOrdersYet')}</h3>
      <p className="orders-empty__desc">
        {t('ordersEmptyHint')}
      </p>
      <Link to={ROUTES.HOME} className="btn btn--primary orders-empty__btn">
        {t('continueShopping')}
      </Link>
    </div>
  );
}
