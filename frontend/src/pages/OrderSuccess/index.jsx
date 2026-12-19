import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { ImageWithFallback } from '../../components/ui/ImageWithFallback/index.jsx';
import { getOrder, isUsableCustomerOrder } from '../../services/orderService.js';
import { formatCurrency } from '../../utils/formatters.js';
import { ROUTES } from '../../constants/routes.js';
import { useLanguage } from '../../context/useLanguage.js';
import './index.css';

export default function OrderSuccess() {
  const { orderId } = useParams();
  const { t, language } = useLanguage();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestSequence = useRef(0);
  const retryTimer = useRef(null);

  const fetchOrderDetails = useCallback((id) => {
    const requestId = ++requestSequence.current;
    if (retryTimer.current) window.clearTimeout(retryTimer.current);
    setLoading(true);
    setOrder(null);
    async function loadOrder(currentAttempt = 0) {
      try {
        const data = await getOrder(id);
        if (!isUsableCustomerOrder(data, id)) throw new Error('Order not found');
        if (requestId !== requestSequence.current) return;
        setOrder(data);
        setError(null);
        setLoading(false);
      } catch {
        if (requestId !== requestSequence.current) return;
        if (currentAttempt < 2) {
          retryTimer.current = window.setTimeout(() => loadOrder(currentAttempt + 1), 500);
        } else {
          setError(true);
          setLoading(false);
        }
      }
    }
    return loadOrder();
  }, []);

  useEffect(() => {
    if (!orderId) {
      setError(true);
      setLoading(false);
      return undefined;
    }
    setError(null);
    fetchOrderDetails(orderId);
    return () => {
      requestSequence.current += 1;
      if (retryTimer.current) window.clearTimeout(retryTimer.current);
    };
  }, [orderId, fetchOrderDetails, t]);

  const handleManualRetry = () => {
    if (orderId) {
      setLoading(true);
      setError(null);
      fetchOrderDetails(orderId);
    }
  };

  const formatOrderDate = (dateStr) => {
    if (!dateStr) return t('justNow');
    try {
      const date = new Date(dateStr);
      if (Number.isNaN(date.getTime())) return t('justNow');
      const locale = language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(date);
    } catch {
      return t('justNow');
    }
  };

  if (loading) {
    return (
      <PageLayout>
        <div className="order-success-page container">
          <div className="order-success-card skeleton-container">
            {/* Header skeleton */}
            <div className="skeleton skeleton-circle"></div>
            <div className="skeleton skeleton-title"></div>
            <div className="skeleton skeleton-text"></div>

            {/* Meta rows skeleton */}
            <div className="order-success-card__meta skeleton-meta">
              <div className="order-success-card__meta-item">
                <div className="skeleton skeleton-label"></div>
                <div className="skeleton skeleton-value"></div>
              </div>
              <div className="order-success-card__meta-item">
                <div className="skeleton skeleton-label"></div>
                <div className="skeleton skeleton-value"></div>
              </div>
            </div>

            {/* Timeline skeleton */}
            <div className="order-timeline">
              <div className="skeleton skeleton-title-sm"></div>
              <div className="order-timeline__steps">
                <div className="order-timeline__step">
                  <div className="skeleton skeleton-step-icon"></div>
                  <div className="skeleton skeleton-step-label"></div>
                </div>
                <div className="order-timeline__connector"></div>
                <div className="order-timeline__step">
                  <div className="skeleton skeleton-step-icon"></div>
                  <div className="skeleton skeleton-step-label"></div>
                </div>
                <div className="order-timeline__connector"></div>
                <div className="order-timeline__step">
                  <div className="skeleton skeleton-step-icon"></div>
                  <div className="skeleton skeleton-step-label"></div>
                </div>
                <div className="order-timeline__connector"></div>
                <div className="order-timeline__step">
                  <div className="skeleton skeleton-step-icon"></div>
                  <div className="skeleton skeleton-step-label"></div>
                </div>
              </div>
            </div>

            {/* Summary skeleton */}
            <div className="order-success-summary">
              <div className="skeleton skeleton-title-sm"></div>
              <div className="skeleton skeleton-summary-item"></div>
              <div className="skeleton skeleton-summary-item"></div>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  if (error || !order) {
    return (
      <PageLayout>
        <div className="order-success-page container">
          <div className="order-success-card order-success-card--error fade-in">
            <div className="order-success-card__badge-circle order-success-card__badge-circle--error">
              ✕
            </div>
            <h1 className="order-success-card__title">{t('orderSuccessLoadTitle')}</h1>
            <p className="order-success-card__desc">
              {t('orderSuccessLoadDescription')}
            </p>
            <div className="order-success-card__actions">
              <button type="button" onClick={handleManualRetry} className="btn btn--primary order-success-card__btn">
                {t('retry')}
              </button>
              <Link to={ROUTES.ORDERS} className="btn btn--outline order-success-card__btn">
                {t('viewOrders')}
              </Link>
              <Link to={ROUTES.HOME} className="btn btn--outline order-success-card__btn">
                {t('continueShopping')}
              </Link>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  // Presentation formatted padded ID
  const paddedOrderId = order.order_number || `SC-${String(order.order_id).padStart(6, '0')}`;

  // Hierarchical date resolution fallback
  const placedDate = order.placed_at || order.created_at || order.updated_at || null;

  // Normalizing Payment Method label for display consistency
  const isPickup = order.fulfillment_method === 'pickup';
  
  const getDisplayPaymentMethod = (method) => {
    if (order.payment_mode === 'udhari') return t('orderCredit');
    if (!method) return isPickup ? t('cashAtPickup') : t('cashOnDelivery');
    const upper = method.toUpperCase();
    if (upper === 'COD' || upper === 'CASH') {
      return isPickup ? t('cashAtPickup') : t('cashOnDelivery');
    }
    if (upper === 'UPI') {
      return t('upiNetBanking');
    }
    return method;
  };

  return (
    <PageLayout>
      <div className="order-success-page container">
        <div className="order-success-card fade-in">
          {/* Header success bubble */}
          <div className="order-success-card__badge-circle">
            ✓
          </div>
          <h1 className="order-success-card__title">{t('orderSuccessTitle')}</h1>
          <p className="order-success-card__desc">
            {t('orderSuccessDescription')}
          </p>

          {/* Quick order metadata */}
          <div className="order-success-card__meta">
            <div className="order-success-card__meta-item">
              <span className="order-success-card__meta-label">{t('orderIdLabel')}</span>
              <span className="order-success-card__meta-value highlight-order">{paddedOrderId}</span>
            </div>
            <div className="order-success-card__meta-item">
              <span className="order-success-card__meta-label">{t('placedOnLabel')}</span>
              <span className="order-success-card__meta-value">{formatOrderDate(placedDate)}</span>
            </div>
          </div>

          {/* Visual Timeline Section */}
          <div className="order-timeline">
            <h4 className="order-timeline__title">{t('orderProgress')}</h4>
            <div className="order-timeline__steps">
              <div className="order-timeline__step order-timeline__step--active">
                <span className="order-timeline__step-icon">✓</span>
                <span className="order-timeline__step-label">{t('orderReceived')}</span>
              </div>
              <div className="order-timeline__connector order-timeline__connector--active"></div>
              <div className="order-timeline__step">
                <span className="order-timeline__step-icon">📦</span>
                <span className="order-timeline__step-label">{isPickup ? t('preparingPickup') : t('preparingDelivery')}</span>
              </div>
              <div className="order-timeline__connector"></div>
              <div className="order-timeline__step">
                <span className="order-timeline__step-icon">🚚</span>
                <span className="order-timeline__step-label">{isPickup ? t('readyForPickup') : t('outForDelivery')}</span>
              </div>
              <div className="order-timeline__connector"></div>
              <div className="order-timeline__step">
                <span className="order-timeline__step-icon">🏠</span>
                <span className="order-timeline__step-label">{isPickup ? t('collected') : t('delivered')}</span>
              </div>
            </div>
          </div>

          {/* "What happens next?" instructions checklist */}
          <div className="order-next-steps">
            <h4 className="order-next-steps__title">{t('whatHappensNext')}</h4>
            <ul className="order-next-steps__list">
              <li>
                <span className="order-next-steps__bullet">•</span>
                <span>{isPickup ? t('pickupReadyMessage') : t('deliveryPreparingMessage')}</span>
              </li>
              <li>
                <span className="order-next-steps__bullet">•</span>
                <span>{isPickup ? t('collectOrderMessage') : t('deliveryPackedMessage')}</span>
              </li>
              <li>
                <span className="order-next-steps__bullet">•</span>
                <span>{isPickup ? t('payAtPickupMessage') : t('deliveryTimingMessage')}</span>
              </li>
            </ul>
          </div>

          {/* Estimated delivery row */}
          <div className="order-success-card__delivery-info">
            <div className="order-success-card__delivery-row">
              <span className="order-success-card__delivery-icon">🕒</span>
              <div>
                <span className="order-success-card__delivery-label">{isPickup ? t('pickupLabel') : t('localDelivery')}</span>
                <span className="order-success-card__delivery-val">{isPickup ? (order.pickup_time ? `${order.pickup_date} · ${order.pickup_time} IST` : t('waitStoreConfirmation')) : (order.delivery_run_time ? `${order.delivery_run_date} · ${order.delivery_run_time} IST` : t('timingConfirmedByStore'))}</span>
              </div>
            </div>
            <p className="order-success-card__delivery-note">
              {t('trackOrderMessage')}
            </p>
          </div>

          {/* Compact summary card */}
          <div className="order-success-summary">
            <h4 className="order-success-summary__title">{t('itemsPurchased')}</h4>
            <ul className="order-success-summary__list">
              {order.items?.map((item) => {
                const hasVariants = item.size || (item.color && item.color !== 'Default' && item.color !== 'none');
                return (
                  <li key={item.order_item_id || item.variant_id} className="order-success-summary__item">
                    <div className="order-success-summary__item-left">
                      <div className="order-success-summary__item-thumb">
                        <ImageWithFallback src={item.image_url} alt={item.product_name} />
                      </div>
                      <div className="order-success-summary__item-info">
                        <span className="order-success-summary__item-name" title={language === 'mr' && item.product_name_mr ? item.product_name_mr : item.product_name}>
                          {language === 'mr' && item.product_name_mr ? item.product_name_mr : item.product_name}
                        </span>
                        <div className="order-success-summary__item-meta">
                          <span>{t('quantityShort').replace('{count}', item.quantity)}</span>
                          {hasVariants && (
                            <span className="order-success-summary__item-variants">
                              ({[item.size, item.color].filter(Boolean).join(' / ')})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="order-success-summary__item-price">
                      {formatCurrency(item.quantity * item.unit_price)}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="order-success-summary__breakdown">
              <div className="order-success-summary__row">
                <span className="order-success-summary__label">{t('paymentMethodLabel')}</span>
                <span className="order-success-summary__value">{getDisplayPaymentMethod(order.payment_method)}</span>
              </div>
              <div className="order-success-summary__row">
                <span className="order-success-summary__label">{t('fulfillmentLabel')}</span>
                <span className="order-success-summary__value">{isPickup ? t('storePickup') : t('localDelivery')}</span>
              </div>
              <div className="order-success-summary__row order-success-summary__row--total">
                <span className="order-success-summary__label order-success-summary__label--total">
                  {order.payment_status === 'paid' ? t('totalPaid') : t('totalPayable')}
                </span>
                <span className="order-success-summary__value order-success-summary__value--total">
                  {formatCurrency(order.total_amount)}
                </span>
              </div>
            </div>
          </div>

          {/* Buttons redirects */}
          <div className="order-success-card__actions">
            <Link to={ROUTES.ORDERS} className="btn btn--primary order-success-card__btn">
              {t('viewOrders')}
            </Link>
            <Link to={ROUTES.HOME} className="btn btn--outline order-success-card__btn">
              {t('continueShopping')}
            </Link>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
