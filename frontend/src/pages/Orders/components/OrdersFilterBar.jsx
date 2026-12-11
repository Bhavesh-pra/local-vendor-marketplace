import './OrdersFilterBar.css';
import { useLanguage } from '../../../context/useLanguage.js';

export default function OrdersFilterBar({ activeFilter, onFilterChange, counts }) {
  const { t } = useLanguage();
  const tabs = [
    { key: 'all', label: t('allOrders') },
    { key: 'active', label: t('activeOrders') },
    { key: 'delivered', label: t('deliveredOrders') },
    { key: 'returned', label: t('returnedOrders') },
    { key: 'cancelled', label: t('cancelledOrders') }
  ];

  return (
    <div className="orders-filter-bar">
      {tabs.map((tab) => {
        const isActive = activeFilter === tab.key;
        const count = counts[tab.key] || 0;
        return (
          <button
            key={tab.key}
            onClick={() => onFilterChange(tab.key)}
            className={`orders-filter-bar__tab ${isActive ? 'orders-filter-bar__tab--active' : ''}`}
            aria-pressed={isActive}
          >
            <span className="orders-filter-bar__label">{tab.label}</span>
            <span className="orders-filter-bar__count">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
