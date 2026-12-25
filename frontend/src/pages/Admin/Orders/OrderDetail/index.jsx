import { PickupDetails } from '../../../../components/Pickup.jsx';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ShoppingBag, User, CreditCard, MapPin, ClipboardList, CheckCircle2, Truck, XCircle, RefreshCw, Banknote, Phone, MessageCircle } from 'lucide-react';
import { adminService } from '../../../../services/adminService.js';
import { markCodCollected } from '../../../../services/paymentService.js';
import { ROUTES } from '../../../../constants/routes.js';
import { useToast } from '../../../../hooks/useToast.js';
import { useDocumentTitle } from '../../../../hooks/useDocumentTitle.js';
import { Spinner } from '../../../../components/ui/Spinner/index.jsx';
import { extractErrorMessage } from '../../../../utils/extractErrorMessage.js';
import { STATUS_MAP } from '../statusMap.js';
import './index.css';

export default function OrderDetail() {
  useDocumentTitle('Order Details — Admin');
  const { id } = useParams();
  const { showToast } = useToast();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [codNotes, setCodNotes] = useState('');
  const [collectingCod, setCollectingCod] = useState(false);
  const loadRequestRef = useRef(0);

  const fetchOrderDetail = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    try {
      setLoading(true);
      setError(null);
      const data = await adminService.getOrderById(id);
      const validOrder = data && typeof data === 'object' && !Array.isArray(data)
        && String(data.order_id) === String(id)
        && typeof data.status === 'string' && data.status.length > 0
        && Array.isArray(data.items) && Array.isArray(data.requests)
        && ['subtotal_amount', 'shipping_amount', 'tax_amount', 'total_amount']
          .every((key) => Number.isFinite(Number(data[key])));
      if (!validOrder) throw new Error('Order details are incomplete. Retry loading this order.');
      if (requestId !== loadRequestRef.current) return;
      setOrder(data);
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      const errMsg = err?.message === 'Order details are incomplete. Retry loading this order.'
        ? err.message
        : extractErrorMessage(err, 'Failed to fetch order details');
      setError(errMsg);
      showToast('error', errMsg);
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    fetchOrderDetail();
  }, [fetchOrderDetail]);

  const handleMarkCodPaid = async () => {
    try {
      setCollectingCod(true);
      await markCodCollected(order.order_id, codNotes || undefined);
      showToast('success', 'COD cash marked as collected. Payment status updated to Paid.');
      setCodNotes('');
      const updated = await adminService.getOrderById(id);
      setOrder(updated);
    } catch (err) {
      const errMsg = extractErrorMessage(err, 'Failed to mark COD as collected');
      showToast('error', errMsg);
    } finally {
      setCollectingCod(false);
    }
  };

  const handleQuickStatusUpdate = async (newStatus) => {
    if (newStatus === 'cancelled' && !window.confirm('Cancel this order and restore its stock?')) return;
    try {
      setUpdating(true);
      await adminService.updateOrderStatus(id, newStatus);
      showToast('success', `Order status updated to ${STATUS_MAP[newStatus].label}`);
      // Reload the available actions alongside the current status.
      const updated = await adminService.getOrderById(id);
      setOrder(updated);
    } catch (err) {
      const errMsg = extractErrorMessage(err, 'Failed to update order status');
      showToast('error', errMsg);
      if (err.response?.status === 409) await fetchOrderDetail();
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <div className="ap-loading">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="order-detail">
        <Link to={ROUTES.ADMIN_ORDERS} className="ap-btn ap-btn--ghost order-detail__back">
          <ArrowLeft size={16} />
          <span>Back to Orders</span>
        </Link>
        <div className="ap-card ap-empty" style={{ borderColor: 'var(--color-danger)', marginTop: '20px' }}>
          <p role="alert" style={{ color: 'var(--color-danger)' }}>{error || 'Order not found'}</p>
          <button type="button" className="ap-btn ap-btn--ghost order-detail__retry" onClick={fetchOrderDetail}>
            <RefreshCw size={16} aria-hidden="true" />
            Retry loading order
          </button>
        </div>
      </div>
    );
  }

  const currentStatusConfig = STATUS_MAP[order.status] || { label: order.status, badgeClass: 'ap-badge--gray' };
  const fallbackStatus = ({
    placed: 'confirmed',
    pending: 'confirmed',
    confirmed: 'packed',
    packed: order.fulfillment_method === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery',
    ready_for_pickup: 'completed',
    out_for_delivery: 'completed',
  })[order.status];
  const nextStatus = order.allowed_statuses
    ? order.allowed_statuses.find(status => !['cancelled', 'returned'].includes(status))
    : fallbackStatus;
  const canCancel = order.allowed_statuses?.includes('cancelled') ??
    ['placed', 'pending', 'confirmed', 'packed', 'ready_for_pickup'].includes(order.status);
  const nextStatusLabel = ({
    confirmed: 'Confirm order',
    packed: 'Mark packed',
    ready_for_pickup: 'Mark ready for pickup',
    out_for_delivery: 'Mark out for delivery',
    completed: 'Complete order',
  })[nextStatus];
  const customerPhone = String(order.customer_phone || '').trim();
  const digits = customerPhone.replace(/\D/g, '');
  const whatsappNumber = digits.length === 10 ? `91${digits}` : digits;

  const getTimelineSteps = (status) => {
    const handoffLabel = order.fulfillment_method === 'pickup' ? 'Ready for pickup' : 'Out for delivery';
    const active = status === 'processing' ? 'confirmed' : status === 'shipped' ? 'out_for_delivery' : status === 'delivered' ? 'completed' : status;
    return [
      {
        key: 'placed',
        label: 'Placed',
        done: true,
        active: active === 'placed' || active === 'pending',
        icon: ShoppingBag
      },
      {
        key: 'confirmed',
        label: 'Confirmed',
        done: ['packed', 'ready_for_pickup', 'out_for_delivery', 'completed', 'returned'].includes(active),
        active: active === 'confirmed',
        icon: ClipboardList
      },
      {
        key: 'packed',
        label: 'Packed',
        done: ['ready_for_pickup', 'out_for_delivery', 'completed', 'returned'].includes(active),
        active: active === 'packed',
        icon: CheckCircle2
      },
      {
        key: 'handoff',
        label: handoffLabel,
        done: ['completed', 'returned'].includes(active),
        active: active === 'ready_for_pickup' || active === 'out_for_delivery',
        icon: Truck
      },
      {
        key: 'completed',
        label: 'Completed',
        done: active === 'completed' || active === 'returned',
        active: active === 'completed',
        icon: CheckCircle2
      }
    ];
  };

  const timelineSteps = getTimelineSteps(order.status);

  return (
    <div className="order-detail">
      <header className="order-detail__header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <Link to={ROUTES.ADMIN_ORDERS} className="ap-btn ap-btn--ghost order-detail__back" style={{ width: 'fit-content' }}>
              <ArrowLeft size={16} style={{ marginRight: '6px' }} />
              <span>Back to Orders</span>
            </Link>
            <Link to="/care" className="ap-btn ap-btn--ghost" style={{ width: 'fit-content' }}>
              <Truck size={16} style={{ marginRight: '6px' }} />
              <span>Delivery, Packing &amp; Handover</span>
            </Link>
          </div>
          <div className="order-detail__header-banner" style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '20px',
            background: 'var(--color-surface-raised)',
            border: '1px solid var(--color-border-subtle)',
            borderRadius: 'var(--radius-lg)',
            padding: '20px 24px',
            marginTop: '8px'
          }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <h1 className="ap-title" style={{ margin: 0, fontSize: '1.75rem' }}>Order #{order.order_number}</h1>
                <span className={`ap-badge ${currentStatusConfig.badgeClass}`} style={{ fontSize: '14px', padding: '4px 12px', textTransform: 'capitalize', fontWeight: '700' }}>
                  {currentStatusConfig.label}
                </span>
              </div>
              <div style={{ marginTop: '6px', fontSize: '14px', color: 'var(--color-text-muted)' }}>
                Placed on {new Date(order.placed_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '12px', textTransform: 'uppercase', color: 'var(--color-text-muted)', letterSpacing: '0.5px' }}>Total Amount</div>
              <div style={{ fontSize: '2rem', fontWeight: '800', color: 'var(--color-brand-secondary)' }}>
                ₹{Number(order.total_amount).toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Cancelled Banner */}
      {order.status === 'cancelled' && (
        <div className="ap-card order-detail__cancelled-alert" style={{
          background: 'hsla(0, 80%, 62%, 0.03)',
          borderColor: 'hsla(0, 80%, 62%, 0.2)',
          borderLeft: '4px solid var(--color-danger)',
          padding: '16px',
          borderRadius: '8px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <XCircle size={20} style={{ color: 'var(--color-danger)' }} />
            <p style={{ color: 'var(--color-danger)', margin: 0, fontWeight: '700', fontSize: '0.875rem' }}>
              Fulfillment Cancelled — This order was cancelled and cannot be processed further.
            </p>
          </div>
        </div>
      )}

      {/* Visual Step Timeline Tracker */}
      {order.status !== 'cancelled' && (
        <div className="ap-card order-detail__timeline-card">
          <h3 className="order-detail__timeline-title">Fulfillment Progress Timeline</h3>
          <div className="order-timeline">
            {timelineSteps.map((step, idx) => {
              const StepIcon = step.icon;
              return (
                <div key={step.key} className={`order-timeline__step ${step.done ? 'step--done' : ''} ${step.active ? 'step--active' : ''} ${step.isSpecial ? 'step--special' : ''}`}>
                  <div className="order-timeline__node-wrap">
                    <div className="order-timeline__node">
                      {step.active && step.key === 'processing' ? (
                        <Spinner size="xs" />
                      ) : (
                        <StepIcon size={14} />
                      )}
                    </div>
                  </div>
                  <div className="order-timeline__info">
                    <div className="order-timeline__label">{step.label}</div>
                  </div>
                  {idx < timelineSteps.length - 1 && (
                    <div className={`order-timeline__connector ${timelineSteps[idx + 1].done ? 'connector--done' : ''}`}></div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="order-detail__grid">
        {/* Left Column: Details */}
        <div className="order-detail__left-col">
          {/* Items Card */}
          <div className="ap-card order-detail__section">
            <h2 className="ap-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShoppingBag size={18} />
              <span>Order Items</span>
            </h2>
            <div className="ap-table-wrap">
              <table className="ap-table">
                <thead>
                  <tr>
                    <th>Product & Variant details</th>
                    <th>Price</th>
                    <th>Qty</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items?.map((item) => (
                    <tr key={item.order_item_id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <img
                            src={item.image_url || '/placeholder-product.svg'}
                            alt={item.product_name}
                            className="order-detail__img"
                            width="60"
                            height="60"
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              e.target.src = '/placeholder-product.svg';
                            }}
                          />
                          <div>
                            <span style={{ fontWeight: '600', color: 'var(--color-text)' }}>{item.product_name}</span>
                            <div className="order-detail__variant-details">
                              {item.sku && <span className="order-detail__variant-sku">{item.sku}</span>}
                              {item.size && <span className="order-detail__variant-meta">Size: {item.size}</span>}
                              {item.color && <span className="order-detail__variant-meta">Color: {item.color}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>₹{Number(item.unit_price).toLocaleString('en-IN')}</td>
                      <td>{item.quantity}</td>
                      <td style={{ textAlign: 'right', fontWeight: '600' }}>
                        ₹{Number(item.line_total).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals Block */}
            <div className="order-detail__totals">
              <div className="order-detail__totals-row">
                <span className="order-detail__label">Subtotal</span>
                <span className="order-detail__value">₹{Number(order.subtotal_amount).toLocaleString('en-IN')}</span>
              </div>
              <div className="order-detail__totals-row">
                <span className="order-detail__label">Shipping</span>
                <span className="order-detail__value">₹{Number(order.shipping_amount).toLocaleString('en-IN')}</span>
              </div>
              <div className="order-detail__totals-row">
                <span className="order-detail__label">Tax</span>
                <span className="order-detail__value">₹{Number(order.tax_amount).toLocaleString('en-IN')}</span>
              </div>
              <div className="order-detail__totals-row order-detail__total-final">
                <span>Total Amount</span>
                <span>₹{Number(order.total_amount).toLocaleString('en-IN')}</span>
              </div>
            </div>
          </div>

          {/* Customer Info Card */}
          <div className="ap-card order-detail__section">
            <h2 className="ap-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <User size={18} />
              <span>Customer Information</span>
            </h2>
            <div className="order-detail__row-grid">
              <div className="order-detail__row">
                <span className="order-detail__label">Full Name</span>
                <span className="order-detail__value">{order.customer_name}</span>
              </div>
              <div className="order-detail__row">
                <span className="order-detail__label">Email ID</span>
                <span className="order-detail__value">{order.customer_email}</span>
              </div>
              <div className="order-detail__row">
                <span className="order-detail__label">Username</span>
                <span className="order-detail__value">
                  <Link to={`/admin/customers/${order.user_id}`} style={{ color: 'var(--color-primary)', textDecoration: 'none', fontWeight: '600' }}>
                    @{order.username}
                  </Link>
                </span>
              </div>
              <div className="order-detail__row">
                <span className="order-detail__label">Phone Number</span>
                <span className="order-detail__value">
                  {order.customer_phone ? order.customer_phone : <span className="missing-data-text">Not Provided</span>}
                </span>
              </div>
            </div>
          </div>

          {/* Delivery Address Card */}
          <div className="ap-card order-detail__section">
            <h2 className="ap-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MapPin size={18} />
              <span>Shipping Address</span>
            </h2>
            <div style={{ lineHeight: '1.6' }}>
              <div className="order-detail__value" style={{ fontWeight: '600' }}>{order.customer_name}</div>
              <div className="order-detail__value">{order.address_line_1}</div>
              {order.address_line_2 && <div className="order-detail__value">{order.address_line_2}</div>}
              <div className="order-detail__value">
                {order.city}, {order.state} - {order.postal_code}
              </div>
              <div className="order-detail__value" style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                Country Code: {order.country_code}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Actions & Requests */}
        <div className="order-detail__right-col">
          {/* Operational Quick Actions Card */}
          <div className="ap-card order-detail__section">
            <h2 className="ap-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <RefreshCw size={18} />
              <span>Fulfillment Actions</span>
            </h2>
            <div className="order-detail__operations">
              <PickupDetails order={order} reload={fetchOrderDetail}/>
              <p><strong>Fulfillment:</strong> {order.fulfillment_method === 'pickup' ? 'Store pickup' : 'Local delivery'}</p>
              {order.fulfillment_method === 'delivery' && <>
                <p><strong>Village:</strong> {[order.delivery_village, order.delivery_landmark, order.delivery_pincode].filter(Boolean).join(' · ') || order.address_line_1 || 'Not provided'}</p>
                {order.delivery_run_date && <p><strong>Delivery run:</strong> {order.delivery_run_date} · {order.delivery_run_time}</p>}
              </>}
              <p><strong>Unavailable items:</strong> {order.substitution_preference === 'no_substitutes' ? 'Do not substitute' : 'Contact customer first'}</p>
              <p><strong>Payment:</strong> {order.payment_mode === 'udhari' ? 'Udhari' : order.payment_method} · {order.payment_status}</p>
              {customerPhone && <div className="order-detail__contact-actions">
                <a className="ap-btn ap-btn--ghost" href={`tel:${customerPhone.replace(/[^\d+]/g, '')}`}><Phone size={15}/> Call customer</a>
                {whatsappNumber && <a className="ap-btn ap-btn--ghost" href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer"><MessageCircle size={15}/> WhatsApp</a>}
              </div>}
            </div>
            <div className="order-detail__actions-block" style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {!nextStatus && canCancel && order.payment_method !== 'COD' && order.payment_status !== 'paid' &&
                <p>Waiting for payment confirmation before fulfilment.</p>}
              {nextStatus && <button className="ap-btn ap-btn--primary" disabled={updating || collectingCod} onClick={() => handleQuickStatusUpdate(nextStatus)}>
                {nextStatusLabel}
              </button>}
              {canCancel && (
                <button className="ap-btn ap-btn--danger" disabled={updating || collectingCod} onClick={() => handleQuickStatusUpdate('cancelled')}>Cancel order</button>
              )}
              {!nextStatus && !canCancel && (
                <p style={{ color: 'var(--color-text-muted)', fontSize: '13px', textAlign: 'center', padding: '12px 0', border: '1px dashed var(--color-border)', borderRadius: '6px' }}>
                  No further fulfillment actions are available.
                </p>
              )}

              {/* COD: Mark Cash Collected */}
              {order.payment_method === 'COD' && order.payment_mode !== 'udhari' && ['pending','failed'].includes(order.payment_status) && !['cancelled','returned'].includes(order.status) && (
                <div style={{ marginTop: '16px', padding: '12px', background: 'hsla(43, 90%, 55%, 0.08)', border: '1px solid hsla(43, 90%, 55%, 0.3)', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                    <Banknote size={16} style={{ color: 'var(--color-warning)' }} />
                    <span style={{ fontWeight: '700', fontSize: '13px', color: 'var(--color-warning)' }}>COD Cash Not Yet Collected</span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '10px', lineHeight: '1.5' }}>
                    Confirm once the customer has paid in cash.
                  </p>
                  <input
                    type="text"
                    placeholder="Optional notes (e.g. collection reference)..."
                    value={codNotes}
                    onChange={(e) => setCodNotes(e.target.value)}
                    style={{ width: '100%', padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--color-border)', marginBottom: '10px', fontSize: '13px', background: 'var(--color-surface)', color: 'var(--color-text)', boxSizing: 'border-box' }}
                  />
                  <button
                    className="ap-btn ap-btn--success"
                    disabled={collectingCod || updating}
                    onClick={handleMarkCodPaid}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                  >
                    <Banknote size={15} />
                    {collectingCod ? 'Recording...' : 'Mark Cash Collected'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Payment Status Card */}
          <div className="ap-card order-detail__section">
            <h2 className="ap-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CreditCard size={18} />
              <span>Payment Details</span>
            </h2>
            <div className="order-detail__row-grid" style={{ marginTop: '16px' }}>
              <div className="order-detail__row">
                <span className="order-detail__label">Method</span>
                <span className="order-detail__value" style={{ textTransform: 'uppercase' }}>{order.payment_mode === 'udhari' ? 'Udhari' : order.payment_method}</span>
              </div>
              <div className="order-detail__row">
                <span className="order-detail__label">Status</span>
                <span
                  className={`ap-badge ${
                    order.payment_status === 'paid' ? 'ap-badge--green'
                    : order.payment_status === 'failed' ? 'ap-badge--red'
                    : order.payment_status === 'refunded' ? 'ap-badge--blue'
                    : order.payment_status === 'partially_refunded' ? 'ap-badge--blue'
                    : 'ap-badge--yellow'
                  }`}
                  style={{ width: 'fit-content' }}
                >
                  {order.payment_status === 'paid' ? 'Paid'
                    : order.payment_status === 'failed' ? 'Failed'
                    : order.payment_status === 'refunded' ? 'Refunded'
                    : order.payment_status === 'partially_refunded' ? 'Partially Refunded'
                    : order.payment_status === 'pending' ? 'Pending'
                    : order.payment_status || 'Unknown'}
                </span>
              </div>
            </div>
          </div>

          {/* Order Requests Card (if any) */}
          <div className="ap-card order-detail__section">
            <h2 className="ap-section-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ClipboardList size={18} />
              <span>Customer Requests</span>
            </h2>
            {(!order.requests || order.requests.length === 0) ? (
              <p style={{ color: 'var(--color-text-muted)', fontSize: '13px', marginTop: '12px' }}>
                No active cancellation, return, or replacement requests.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '12px' }}>
                {order.requests.map((req) => {
                  let typeClass = 'ap-badge--blue';
                  if (req.request_type === 'cancel') typeClass = 'ap-badge--red';
                  if (req.request_type === 'return') typeClass = 'ap-badge--yellow';

                  let statusClass = 'ap-badge--yellow';
                  if (req.status === 'approved') statusClass = 'ap-badge--green';
                  if (req.status === 'rejected') statusClass = 'ap-badge--red';

                  return (
                    <div key={req.request_id} style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <span className={`ap-badge ${typeClass}`} style={{ textTransform: 'capitalize' }}>
                          {req.request_type}
                        </span>
                        <span className={`ap-badge ${statusClass}`} style={{ textTransform: 'capitalize' }}>
                          {req.status}
                        </span>
                      </div>
                      <p style={{ fontSize: '13px', color: 'var(--color-text-muted)', margin: '4px 0' }}>
                        <strong>Reason:</strong> {req.reason || 'None provided'}
                      </p>
                      {req.admin_note && (
                        <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', fontStyle: 'italic', margin: '4px 0' }}>
                          <strong>Admin Note:</strong> {req.admin_note}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
