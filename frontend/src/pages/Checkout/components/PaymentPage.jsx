import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageLayout } from '../../../components/layout/PageLayout/index.jsx';
import { getOrder, isUsableCustomerOrder } from '../../../services/orderService.js';
import { getPaymentConfig, initiatePayment, verifyRazorpayPayment } from '../../../services/paymentService.js';
import { formatCurrency } from '../../../utils/formatters.js';
import { useLanguage } from '../../../context/useLanguage.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import './PaymentPage.css';

const loadRazorpayCheckout = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve();
  const existing = document.querySelector('script[data-razorpay-checkout]');
  if (existing) {
    if (existing.dataset.loaded === 'true' && window.Razorpay) return resolve();
    existing.addEventListener('load', resolve, { once: true });
    existing.addEventListener('error', () => reject(new Error('Unable to load the secure Razorpay checkout. Check your connection and retry.')), { once: true });
    return;
  }
  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.async = true;
  script.dataset.razorpayCheckout = 'true';
  script.onload = () => { script.dataset.loaded = 'true'; resolve(); };
  script.onerror = () => {
    script.remove();
    reject(new Error('Unable to load the secure Razorpay checkout. Check your connection and retry.'));
  };
  document.body.appendChild(script);
});

export function PaymentPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  useDocumentTitle(t('completePayment'));
  const [order, setOrder] = useState(null);
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadCount, setReloadCount] = useState(0);
  const supportsOnlineMethod = ['UPI', 'CARD'].includes(String(order?.payment_method || '').toUpperCase());
  const cashMethodLabel = order?.fulfillment_method === 'pickup' ? t('cashAtPickup') : t('cashOnDelivery');
  const gatewayConfigured = Boolean(paymentConfig?.enabled && paymentConfig?.key_id);
  const canPayOnline = Boolean(order && supportsOnlineMethod && Number(order.total_amount) > 0 && gatewayConfigured && !['cancelled', 'returned'].includes(String(order.status || '').toLowerCase()) && order.payment_status !== 'paid');
  const onlineUnavailable = !canPayOnline;
  const paymentStatusLabel = ({ paid: t('paid'), failed: t('failed'), pending: t('pending') })[String(order?.payment_status || 'pending').toLowerCase()] || order?.payment_status;

  const refreshOrder = useCallback(async () => {
    const nextOrder = await getOrder(orderId);
    if (!isUsableCustomerOrder(nextOrder, orderId)) {
      throw new Error(t('orderNotFound'));
    }
    setOrder(nextOrder);
    if (nextOrder.payment_status === 'paid') navigate(`/order-success/${orderId}`, { replace: true });
    return nextOrder;
  }, [navigate, orderId, t]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getOrder(orderId), getPaymentConfig()])
      .then(([orderResult, configResult]) => {
        if (!active) return;
        if (orderResult.status === 'rejected') throw orderResult.reason;
        const orderData = orderResult.value;
        if (!isUsableCustomerOrder(orderData, orderId)) {
          const missingOrder = new Error(t('orderNotFound'));
          missingOrder.response = { status: 404 };
          throw missingOrder;
        }
        setOrder(orderData);
        setPaymentConfig(configResult.status === 'fulfilled' && configResult.value && typeof configResult.value === 'object' ? configResult.value : {});
        if (orderData.payment_status === 'paid') navigate(`/order-success/${orderId}`, { replace: true });
      })
      .catch((loadError) => {
        if (active) setError(loadError.response?.status === 404 ? t('orderNotFound') : (loadError.response?.data?.message || t('paymentOrderLoadError')));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [navigate, orderId, reloadCount, t]);

  const handlePay = async () => {
    if (!order || paying || !canPayOnline) return;
    setPaying(true);
    setError('');
    setNotice('');
    try {
      if (!paymentConfig?.enabled || !paymentConfig.key_id) {
        throw new Error('Online payment is not configured. You can still review the order or contact the store.');
      }
      const paymentAttemptKey = globalThis.crypto?.randomUUID?.() || `razorpay-${orderId}-${Date.now()}`;
      const payment = await initiatePayment(orderId, order.payment_method === 'CARD' ? 'CARD' : 'UPI', paymentAttemptKey);
      await loadRazorpayCheckout();

      const checkout = new window.Razorpay({
        key: payment.key_id,
        amount: payment.amount_paise,
        currency: payment.currency,
        name: 'Store checkout',
        description: `Order ${order.order_number}`,
        order_id: payment.provider_order_id,
        method: order.payment_method === 'CARD' ? 'card' : 'upi',
        prefill: {
          name: order.customer_name || '',
          email: order.customer_email || '',
          contact: order.customer_phone || ''
        },
        theme: { color: '#0f766e' },
        handler: async (details) => {
          setPaying(true);
          setNotice('Confirming your payment securely…');
          try {
            await verifyRazorpayPayment(details);
            navigate(`/order-success/${orderId}`, { replace: true });
          } catch (verifyError) {
            try {
              const latestOrder = await refreshOrder();
              if (latestOrder.payment_status === 'paid') return;
            } catch { /* The signed webhook may still confirm the order shortly. */ }
            setError(verifyError.response?.data?.message || 'We received the payment response but could not confirm it yet. Check your order status before paying again.');
            setNotice('Razorpay is still confirming the payment. Refresh the order status before starting another payment.');
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: () => {
            setPaying(false);
            setNotice('Checkout was closed. You can safely try again or return to your orders.');
          }
        }
      });
      checkout.on('payment.failed', (failure) => {
        setPaying(false);
        setError(failure.error?.description || 'Payment was not completed. You can retry this order.');
      });
      checkout.open();
      setPaying(false);
    } catch (payError) {
      setError(payError.response?.data?.message || payError.message || 'Unable to start payment. Please retry.');
      setPaying(false);
    }
  };

  if (loading) {
    return <PageLayout><div className="payment-container"><div className="payment-card"><p role="status">{t('loadingOrderDetails')}</p></div></div></PageLayout>;
  }

  return (
    <PageLayout>
      <div className="payment-container">
        <section className="payment-card" aria-labelledby="payment-title">
          <div className="payment-card__header">
            <h1 id="payment-title" className="payment-title">{t('completePayment')}</h1>
            {order && <p className="payment-subtitle">{t('orderSingular')} {order.order_number || orderId}</p>}
          </div>

          {error && <div className="payment-message payment-message--error" role="alert">{error}</div>}
          {notice && <div className="payment-message" role="status">{notice}</div>}
          {order && (
            <div className="payment-details">
              <div className="detail-row"><span className="detail-label">{t('paymentMethod')}</span><span className="detail-value">{supportsOnlineMethod ? t('onlineViaRazorpay') : cashMethodLabel}</span></div>
              <div className="detail-row"><span className="detail-label">{t('paymentStatus')}</span><span className="detail-value">{paymentStatusLabel}</span></div>
              <div className="detail-row"><span className="detail-label">{t('grandTotal')}</span><span className="detail-value total-amount">{formatCurrency(Number(order.total_amount || 0))}</span></div>
            </div>
          )}

          {order && !supportsOnlineMethod && <p className="payment-subtitle">{order.fulfillment_method === 'pickup' ? t('payWhenCollect') : t('payWhenDelivered')}</p>}
          {order && supportsOnlineMethod && !gatewayConfigured && <p className="payment-subtitle">{t('paymentOnlineUnavailable')}</p>}
          {error === '' && order?.payment_status === 'paid' && <p role="status">{t('paymentConfirmed')}</p>}

          {error && !order && (
            <button type="button" className="payment-action" onClick={() => { setLoading(true); setError(''); setReloadCount((count) => count + 1); }}>
              {t('retryLoad')}
            </button>
          )}

          {order && supportsOnlineMethod && (
            <button type="button" className="payment-action" onClick={handlePay} disabled={paying || onlineUnavailable || ['cancelled', 'returned'].includes(order.status) || order.payment_status === 'paid'}>
              {paying ? t('preparingSecureCheckout') : t('paySecurely')}
            </button>
          )}
          <div className="payment-links">
            <Link to="/orders">{t('viewOrders')}</Link>
          </div>
          {canPayOnline && <p className="payment-subtitle">UPI and cards are handled by Razorpay Checkout.</p>}
        </section>
      </div>
    </PageLayout>
  );
}

export default PaymentPage;
