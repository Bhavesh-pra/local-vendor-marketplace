import {Link as CareLink} from 'react-router-dom';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { OrderCard } from './components/OrderCard/index.jsx';
import { Spinner } from '../../components/ui/Spinner/index.jsx';
import { ErrorState } from '../../components/ui/ErrorState/index.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { getMyOrders } from '../../services/orderService.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import OrdersFilterBar from './components/OrdersFilterBar.jsx';
import OrdersEmpty from './components/OrdersEmpty.jsx';
import { useLanguage } from '../../context/useLanguage.js';
import './index.css';

const ACTIVE_STATUSES = ['placed', 'pending', 'confirmed', 'packed', 'ready_for_pickup', 'out_for_delivery', 'processing', 'shipped'];

export default function Orders() {
  const { t,language } = useLanguage();
  useDocumentTitle(t('myOrdersTitle'));

  // Page level states
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');

  // Fetch list of orders on mount
  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getMyOrders();
      setOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load your orders.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Compute counts for all filter chips based on full orders list
  const filterCounts = useMemo(() => {
    const counts = { all: 0, active: 0, delivered: 0, returned: 0, cancelled: 0 };
    orders.forEach((order) => {
      const status = order.status?.toLowerCase();
      counts.all += 1;
      if (ACTIVE_STATUSES.includes(status)) {
        counts.active += 1;
      } else if (['completed', 'delivered'].includes(status)) {
        counts.delivered += 1;
      } else if (status === 'returned') {
        counts.returned += 1;
      } else if (status === 'cancelled') {
        counts.cancelled += 1;
      }
    });
    return counts;
  }, [orders]);

  // Perform instant client-side filtering
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const status = order.status?.toLowerCase();
      if (activeFilter === 'active') {
        return ACTIVE_STATUSES.includes(status);
      }
      if (activeFilter === 'delivered') {
        return ['completed', 'delivered'].includes(status);
      }
      if (activeFilter === 'returned') {
        return status === 'returned';
      }
      if (activeFilter === 'cancelled') {
        return status === 'cancelled';
      }
      return true; // 'all'
    });
  }, [orders, activeFilter]);

  // Generate header text and counts
  const getHeaderInfo = () => {
    let label = t('allOrders');
    let count = filterCounts.all;
    if (activeFilter === 'active') {
      label = t('activeOrders');
      count = filterCounts.active;
    } else if (activeFilter === 'delivered') {
      label = t('deliveredOrders');
      count = filterCounts.delivered;
    } else if (activeFilter === 'returned') {
      label = t('returnedOrders');
      count = filterCounts.returned;
    } else if (activeFilter === 'cancelled') {
      label = t('cancelledOrders');
      count = filterCounts.cancelled;
    }
    const suffix = count === 1 ? t('order') : t('ordersPlural');
    return { label, countString: `${count} ${suffix}` };
  };

  const { label: headerLabel, countString: headerCount } = getHeaderInfo();
  const renderHeader = (showCount = false) => (
    <div className="orders-page__header">
      <h1 className="orders-page__title">{t('myOrdersTitle')}</h1><CareLink className="care-link" to="/care">{language==='hi'?'डिलीवरी और मदद':language==='mr'?'वितरण व मदत':'Deliveries & help'} →</CareLink>
      {showCount && <p className="orders-page__count-badge">{headerLabel} &bull; {headerCount}</p>}
    </div>
  );

  if (loading) {
    return (
      <PageLayout>
        <div className="orders-page container">
          {renderHeader()}
          <div className="orders-page__loading" role="status" aria-live="polite">
            <Spinner size="lg" />
            <p className="orders-page__loading-text">{t('loadingOrders')}</p>
          </div>
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout>
        <div className="orders-page container">
          {renderHeader()}
          <div className="orders-page__error">
            <ErrorState message={error} onRetry={fetchOrders} />
          </div>
        </div>
      </PageLayout>
    );
  }

  // Entirely empty state (zero purchases placed by user)
  if (orders.length === 0) {
    return (
      <PageLayout>
        <div className="orders-page container">
          {renderHeader()}
          <OrdersEmpty />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <div className="orders-page container">
        {/* Page Title & Count */}
        {renderHeader(true)}

        {/* Dynamic filter tab bar */}
        <OrdersFilterBar
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
          counts={filterCounts}
        />

        {/* Filtered Orders list */}
        {filteredOrders.length === 0 ? (
          <div className="orders-page__no-match">
            {activeFilter === 'cancelled' && (
              <>
                <h4 className="orders-page__no-match-title">{t('noCancelledOrders')}</h4>
                <p className="orders-page__no-match-desc">{t('cancelledOrdersEmptyHint')}</p>
              </>
            )}
            {activeFilter === 'delivered' && (
              <>
                <h4 className="orders-page__no-match-title">{t('noDeliveredOrders')}</h4>
                <p className="orders-page__no-match-desc">{t('deliveredOrdersEmptyHint')}</p>
              </>
            )}
            {activeFilter === 'returned' && (
              <>
                <h4 className="orders-page__no-match-title">{t('noReturnedOrders')}</h4>
                <p className="orders-page__no-match-desc">{t('returnedOrdersEmptyHint')}</p>
              </>
            )}
            {activeFilter === 'active' && (
              <>
                <h4 className="orders-page__no-match-title">{t('noActiveOrders')}</h4>
                <p className="orders-page__no-match-desc">{t('activeOrdersEmptyHint')}</p>
              </>
            )}
            {activeFilter === 'all' && (
              <>
                <h4 className="orders-page__no-match-title">{t('noMatchingOrders')}</h4>
                <p className="orders-page__no-match-desc">{t('matchingOrdersEmptyHint')}</p>
              </>
            )}
          </div>
        ) : (
          <div className="orders-page__list">
            {filteredOrders.map((order) => (
              <OrderCard key={order.order_id} order={order} />
            ))}
          </div>
        )}
      </div>
    </PageLayout>
  );
}
