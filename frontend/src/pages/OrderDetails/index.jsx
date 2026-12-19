import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, XCircle, ShoppingBag, Copy, Check } from 'lucide-react';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { Spinner } from '../../components/ui/Spinner/index.jsx';
import { getOrder, cancelOrder, getOrderEvents, isUsableCustomerOrder } from '../../services/orderService.js';
import { formatDate } from '../../utils/formatters.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { ROUTES } from '../../constants/routes.js';
import { useLanguage } from '../../context/useLanguage.js';

// Order Components
import OrderTimeline from './components/OrderTimeline.jsx';
import OrderAddressCard from './components/OrderAddressCard.jsx';
import OrderItemsList from './components/OrderItemsList.jsx';
import OrderPaymentCard from './components/OrderPaymentCard.jsx';
import OrderSummaryCard from './components/OrderSummaryCard.jsx';
import { PickupDetails } from '../../components/Pickup.jsx';
import OrderDeliveryCard from './components/OrderDeliveryCard.jsx';
import OrderStatusBadge from '../Orders/components/OrderStatusBadge.jsx';

// Phase 2C.2 & 2C.3 Components
import OrderStatusMessage from './components/OrderStatusMessage.jsx';
import OrderNotesCard from './components/OrderNotesCard.jsx';
import OrderSupportCard from './components/OrderSupportCard.jsx';
import CancelOrderModal from './components/CancelOrderModal.jsx';
import OrderActivityCard from './components/OrderActivityCard.jsx';

import './index.css';

export default function OrderDetails() {
  const { id } = useParams();
  const { t } = useLanguage();
  const { showToast } = useToast();
  useDocumentTitle(`${t('orders')} #${id}`);

  // Page level states
  const [order, setOrder] = useState(null);
  const [events, setEvents] = useState([]);
  const [eventsError, setEventsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [referenceNow] = useState(() => Date.now());
  const orderRequestSequence = useRef(0);
  const eventsRequestSequence = useRef(0);

  const fetchOrderDetails = useCallback(async (orderId) => {
    const requestId = ++orderRequestSequence.current;
    setLoading(true);
    setError(null);
    try {
      const data = await getOrder(orderId);
      if (requestId !== orderRequestSequence.current) return;
      if (!isUsableCustomerOrder(data, orderId)) {
        const notFound = new Error(t('orderNotFound'));
        notFound.response = { status: 404 };
        throw notFound;
      }
      setOrder(data);
    } catch (err) {
      if (requestId !== orderRequestSequence.current) return;
      setError(err.response?.status === 404 ? t('orderNotFound') : t('orderLoadError'));
    } finally {
      if (requestId === orderRequestSequence.current) setLoading(false);
    }
  }, [t]);

  const fetchEvents = useCallback(async (orderId) => {
    const requestId = ++eventsRequestSequence.current;
    setEventsError(false);
    try {
      const data = await getOrderEvents(orderId);
      if (requestId !== eventsRequestSequence.current) return;
      if (!Array.isArray(data) || data.some((event) => !event || typeof event !== 'object')) throw new Error('Order events response was invalid.');
      setEvents(data);
    } catch {
      if (requestId !== eventsRequestSequence.current) return;
      setEvents([]);
      setEventsError(true);
    }
  }, []);

  useEffect(() => {
    if (id) {
      setLoading(true);
      setError(null);
      fetchOrderDetails(id);
      fetchEvents(id);
    }
    return () => {
      orderRequestSequence.current += 1;
      eventsRequestSequence.current += 1;
    };
  }, [id, fetchOrderDetails, fetchEvents]);

  // Handle Copy Order Number
  const handleCopyOrderNumber = async () => {
    if (!order?.order_number) return;
    try {
      await navigator.clipboard.writeText(order.order_number);
      setCopiedOrderId(true);
      showToast('success', t('orderNumberCopied'));
      setTimeout(() => setCopiedOrderId(false), 2000);
    } catch {
      showToast('error', t('orderCopyFailed'));
    }
  };

  // Handle Cancellation confirm from modal
  const handleCancelConfirm = async () => {
    setIsCancelModalOpen(false);
    setCancelling(true);
    try {
      await cancelOrder(id);
      showToast('success', 'Order cancelled successfully!');
      
      // Update local order status immediately to trigger success state
      setOrder((prev) => ({
        ...prev,
        status: 'cancelled',
        updated_at: new Date().toISOString()
      }));
      
      // Refresh event logs
      fetchEvents(id);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to cancel order.';
      showToast('error', msg);
    } finally {
      setCancelling(false);
    }
  };

  const handleManualRetry = () => {
    if (id) {
      setLoading(true);
      setError(null);
      fetchOrderDetails(id);
      fetchEvents(id);
    }
  };

  // Order Age formatting
  const formatOrderAge = (placedAt) => {
    if (!placedAt) return '';
    try {
      const diffMs = referenceNow - new Date(placedAt).getTime();
      if (!Number.isFinite(diffMs) || diffMs < 0) return '';
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffMins < 1) return t('placedJustNow');
      if (diffMins < 60) return t(diffMins === 1 ? 'placedMinuteAgo' : 'placedMinutesAgo').replace('{count}', String(diffMins));
      if (diffHours < 24) return t(diffHours === 1 ? 'placedHourAgo' : 'placedHoursAgo').replace('{count}', String(diffHours));
      return t(diffDays === 1 ? 'placedDayAgo' : 'placedDaysAgo').replace('{count}', String(diffDays));
    } catch {
      return '';
    }
  };

  if (loading) {
    return (
      <PageLayout>
        <div className="order-details-page__loading">
          <Spinner size="lg" />
          <p className="order-details-page__loading-text">{t('loadingOrderDetails')}</p>
        </div>
      </PageLayout>
    );
  }

  if (error || !order) {
    return (
      <PageLayout>
        <div className="order-details-page container">
          <div className="order-details-error-card fade-in">
            <div className="order-details-error-card__badge">✕</div>
            <h1 className="order-details-error-card__title">{error === t('orderNotFound') ? t('orderNotFound') : t('orderDetailsUnavailable')}</h1>
            <p className="order-details-error-card__desc">
              {error === t('orderNotFound')
                ? `SC-${String(id).padStart(6, '0')}`
                : error}
            </p>
            <div className="order-details-error-card__actions">
              <button onClick={handleManualRetry} className="btn btn--primary order-details-error-card__btn" type="button">
                {t('tryAgain')}
              </button>
              <Link to={ROUTES.ORDERS} className="btn btn--outline order-details-error-card__btn">
                {t('orders')}
              </Link>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  const paddedOrderId = order.order_number || `SC-${String(order.order_id).padStart(6, '0')}`;
  const lowerStatus = order.status?.toLowerCase();
  const placedDate = order.placed_at || order.created_at || order.updated_at || null;

  return (
    <PageLayout>
      <div className="order-details-page container">
        {/* Back Link & Header info */}
        <div className="order-details-page__header">
          <Link to={ROUTES.ORDERS} className="order-details-page__back-link">
            <ArrowLeft size={16} />
            <span>{t('backToOrders')}</span>
          </Link>
          
          <div className="order-details-page__title-row">
            <div className="order-details-page__title-and-badge">
              <h1 className="order-details-page__title">{paddedOrderId}</h1>
              <button 
                onClick={handleCopyOrderNumber} 
                className="order-details-page__copy-btn"
                title={t('copyOrderNumber')}
                aria-label={t('copyOrderNumber')}
                type="button"
              >
                {copiedOrderId ? <Check size={14} className="order-details-page__copy-icon--success" /> : <Copy size={14} />}
              </button>
              <OrderStatusBadge status={order.status} />
            </div>
            <div className="order-details-page__meta-info">
              <p className="order-details-page__subtitle">
                {t('orderPlacedOn').replace('{date}', formatDate(placedDate))}
              </p>
              <p className="order-details-page__age">
                {formatOrderAge(placedDate)}
              </p>
            </div>
          </div>
        </div>

        <div className="order-details-page__content">
          {/* Left Column: Timeline, Status Message Card, Items List */}
          <div className="order-details-page__main-col">
            <OrderTimeline status={order.status} fulfillmentMethod={order.fulfillment_method} />
            
            <OrderStatusMessage status={order.status} />
            
            <OrderItemsList items={order.items} orderId={id} onRefresh={() => fetchOrderDetails(id)} />
          </div>

          {/* Right Column: Sidebar ordered layout */}
          <div className="order-details-page__sidebar-col">
            {/* 1. Delivery Card */}
            <PickupDetails order={order} reload={()=>fetchOrderDetails(id)}/>
            <OrderDeliveryCard
              status={order.status}
              placedAt={placedDate}
              updatedAt={order.updated_at}
              order={order}
            />

            {/* 2. Shipping Information */}
            <OrderAddressCard order={order} />

            {/* Conditionally rendered Order Notes Card */}
            <OrderNotesCard notes={order.notes} />
            
            {/* 3. Payment Details */}
            <OrderPaymentCard order={order} />
            
            {/* 4. Price Summary */}
            <OrderSummaryCard order={order} />

            {/* 5. Activity Feed */}
            <OrderActivityCard events={events} error={eventsError} onRetry={() => fetchEvents(id)} />

            {/* 6. Action Bar & Support Card */}
            <div className="order-details-actions">
              {/* Cancel option for pending orders only */}
              {['placed', 'pending'].includes(lowerStatus) && (
                <div className="order-details-actions__wrap">
                  <button
                    type="button"
                    onClick={() => setIsCancelModalOpen(true)}
                    className="btn btn--outline order-details-actions__btn-cancel"
                    disabled={cancelling}
                  >
                    <XCircle size={16} />
                    <span>{t('cancelOrder')}</span>
                  </button>
                </div>
              )}

              {/* Continue Shopping option for cancelled orders */}
              {lowerStatus === 'cancelled' && (
                <Link to={ROUTES.HOME} className="btn btn--primary order-details-actions__btn-shop">
                  <ShoppingBag size={16} />
                  <span>{t('browseGroceries')}</span>
                </Link>
              )}

              {/* A simple route back to the grocery catalog for completed orders. */}
              {['completed', 'delivered'].includes(lowerStatus) && (
                <Link to={ROUTES.HOME} className="btn btn--primary order-details-actions__btn-shop">
                  <ShoppingBag size={16} />
                  <span>{t('browseGroceries')}</span>
                </Link>
              )}
            </div>

            <OrderSupportCard />
          </div>
        </div>
      </div>

      {/* Confirmation Modal overlay */}
      <CancelOrderModal 
        isOpen={isCancelModalOpen}
        onClose={() => setIsCancelModalOpen(false)}
        onConfirm={handleCancelConfirm}
        isCancelling={cancelling}
      />
    </PageLayout>
  );
}
