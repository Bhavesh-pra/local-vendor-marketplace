import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { CheckoutCustomerForm } from './components/CheckoutCustomerForm.jsx';
import { CheckoutDeliveryCard } from './components/CheckoutDeliveryCard.jsx';
import { CheckoutPaymentSelector } from './components/CheckoutPaymentSelector.jsx';
import { Offers } from '../../Deals';
import {useLocation} from 'react-router-dom';
import { OrderSummary } from './components/OrderSummary/index.jsx';
import { CouponInput } from './components/CouponInput/index.jsx';
import { Spinner } from '../../components/ui/Spinner/index.jsx';
import { ErrorState } from '../../components/ui/ErrorState/index.jsx';
import { useCart } from '../../hooks/useCart.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { PickupSelect } from '../../components/Pickup.jsx';
import { getCarts, getCartItemsById, getCartSummary, getDeliveryOptions } from '../../services/cartService.js';
import { getProducts } from '../../services/productService.js';
import { placeOrder } from '../../services/orderService.js';
import { formatCurrency } from '../../utils/formatters.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import { useTelemetry } from '../../hooks/useTelemetry.js';
import { useLanguage } from '../../context/useLanguage.js';
import { ROUTES } from '../../constants/routes.js';
import { AlertCircle } from 'lucide-react';
import './index.css';

const CHECKOUT_STORAGE_KEYS = {
  name: 'checkout_name',
  phone: 'checkout_phone',
  email: 'checkout_email',
  addressLine1: 'checkout_address_line1',
  delivery_landmark: 'checkout_delivery_landmark',
  delivery_area_id: 'checkout_delivery_area_id',
};

const readCheckoutDraft = (key) => {
  try {
    return sessionStorage.getItem(key) || '';
  } catch {
    return '';
  }
};

const writeCheckoutDraft = (key, value) => {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Checkout must keep working even when browser storage is unavailable.
  }
};

const clearCheckoutDraft = () => {
  try {
    Object.values(CHECKOUT_STORAGE_KEYS).forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Non-critical cleanup.
  }
};

/**
 * Checkout Page — collects shipping & payment info, displays order summary,
 * pre-fills user details, validates inputs, and handles order submission.
 */
export default function Checkout() {
  const { t,language } = useLanguage();
  const {state}=useLocation();
  useDocumentTitle(t('checkoutTitle'));

  const navigate = useNavigate();
  const { cartId, setCartId, resetCart } = useCart();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { trackEvent } = useTelemetry();

  // Data states
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Form state fields
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    addressLine1: '',
    delivery_landmark: '',
    delivery_area_id: '',
    delivery_pincode: '',
    delivery_run_id: '',
    delivery_run_date: '',
    fulfillment_method: 'delivery',
    substitution_preference: 'contact_first',
    notes: '',
    paymentMethod: 'COD',
  });

  const [errors, setErrors] = useState({});
  useEffect(() => {
    let active=true;
    import('../../lib/axios.js').then(({default:api})=>api.get('/me/profile')).then(({data})=>{
      if(active)setFormData(prev=>({
        ...prev,
        phone:prev.phone||data.phone||'',
        email:prev.email||data.email||'',
        addressLine1:prev.addressLine1||data.address_line_1||'',
      }));
    }).catch(()=>{});
    return ()=>{active=false};
  }, []);
  const [submitting, setSubmitting] = useState(false);
  const [backendError, setBackendError] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState(null);
  const [pickup,setPickup] = useState(null);
  const [deliveryOptions, setDeliveryOptions] = useState({ delivery_enabled: false, areas: [], runs: [] });
  const [paymentMethodAvailable, setPaymentMethodAvailable] = useState(false);
  const [paymentConfigLoading, setPaymentConfigLoading] = useState(true);
  const [paymentConfigLoadFailed, setPaymentConfigLoadFailed] = useState(false);
  const handlePaymentAvailability = useCallback((available, status) => {
    setPaymentMethodAvailable(available);
    setPaymentConfigLoading(status === 'loading');
    setPaymentConfigLoadFailed(status === 'error');
  }, []);

  // Coupon state — the applied coupon result from the backend, or null
  const [appliedCoupon, setAppliedCoupon] = useState(()=>typeof state?.coupon==='string'?{coupon_code:state.coupon,discount_amount:0}:null);

  // Pricing summary state (Phase 5F)
  const [summary, setSummary] = useState({
    original_price: 0,
    subtotal: 0,
    discount_amount: 0,
    coupon_savings: 0,
    shipping_fee: 0,
    tax_amount: 0,
    final_total: 0
  });

  // Prefill only from the active checkout tab, not persistent browser storage.
  useEffect(() => {
    const cachedName = readCheckoutDraft(CHECKOUT_STORAGE_KEYS.name) || user?.username || '';
    const cachedPhone = readCheckoutDraft(CHECKOUT_STORAGE_KEYS.phone);
    const cachedEmail = readCheckoutDraft(CHECKOUT_STORAGE_KEYS.email);
    const cachedAddr1 = readCheckoutDraft(CHECKOUT_STORAGE_KEYS.addressLine1);
    setFormData((prev) => ({
      ...prev,
      name: cachedName,
      phone: cachedPhone,
      email: cachedEmail,
      addressLine1: cachedAddr1,
      delivery_landmark: readCheckoutDraft(CHECKOUT_STORAGE_KEYS.delivery_landmark),
      delivery_area_id: readCheckoutDraft(CHECKOUT_STORAGE_KEYS.delivery_area_id),
    }));
  }, [user]);

  const fetchCheckoutData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let activeCartId = cartId;

      if (!activeCartId) {
        const carts = await getCarts();
        const cartsList = Array.isArray(carts) ? carts : carts?.carts ?? [];
        const active = cartsList.find((c) => c.status === 'active');
        if (active) {
          activeCartId = active.cart_id;
          setCartId(activeCartId);
        }
      }

      if (!activeCartId) {
        setItems([]);
        setLoading(false);
        return;
      }

      const [cartItems, productsList, deliveryData] = await Promise.all([
        getCartItemsById(activeCartId),
        getProducts(),
        getDeliveryOptions()
      ]);

      const rawItems = Array.isArray(cartItems) ? cartItems : [];
      const products = Array.isArray(productsList) ? productsList : (productsList?.items ?? productsList?.products ?? []);

      const merged = rawItems.map((item) => {
        const prod = products.find((p) => p.product_id === item.product_id);
        return {
          ...item,
          product_name: prod?.product_name || `Product #${item.product_id}`,
        };
      });

      setItems(merged);
      setDeliveryOptions(deliveryData);
      if (!deliveryData.delivery_enabled) {
        setFormData((prev) => ({ ...prev, fulfillment_method: 'pickup' }));
      } else {
        const selectedRun = deliveryData.runs.find((run) => run.available);
        setFormData((prev) => {
          const selectedArea = deliveryData.areas.find((area) => String(area.delivery_area_id) === String(prev.delivery_area_id)) || deliveryData.areas[0];
          return ({
          ...prev,
          fulfillment_method: prev.fulfillment_method || 'delivery',
          delivery_area_id: prev.delivery_area_id || String(selectedArea?.delivery_area_id || ''),
          delivery_pincode: selectedArea?.pincode || '',
          delivery_run_id: prev.delivery_run_id || String(selectedRun?.delivery_run_id || ''),
          delivery_run_date: prev.delivery_run_date || selectedRun?.date || '',
          });
        });
      }
    } catch (err) {
      setError(extractErrorMessage(err, t('checkoutError')));
    } finally {
      setLoading(false);
    }
  }, [cartId, setCartId, t]);

  const quoteInput = useMemo(() => ({
    fulfillment_method: formData.fulfillment_method,
    delivery_area_id: formData.delivery_area_id || undefined,
    pincode: formData.delivery_pincode || undefined,
    delivery_run_id: formData.delivery_run_id || undefined,
    delivery_run_date: formData.delivery_run_date || undefined,
  }), [formData.fulfillment_method, formData.delivery_area_id, formData.delivery_pincode, formData.delivery_run_id, formData.delivery_run_date]);

  useEffect(() => {
    if (!cartId || !quoteInput.fulfillment_method) return;
    if (quoteInput.fulfillment_method === 'delivery' && (!quoteInput.delivery_area_id || !quoteInput.delivery_run_id || !quoteInput.delivery_run_date)) return;
    let current = true;
    setQuoteLoading(true);
    setQuoteError(null);
    getCartSummary(appliedCoupon?.coupon_code || '', quoteInput).then((result) => {
      if (!current) return;
      if(appliedCoupon&&!result.coupon_valid){
        setAppliedCoupon(null);
        showToast('error',result.coupon_message||t('invalidCoupon'));
      } else if(appliedCoupon&&Number(appliedCoupon.discount_amount)!==Number(result.coupon_savings)){
        setAppliedCoupon({...appliedCoupon,discount_amount:result.coupon_savings});
      }
      setSummary(result);
      setBackendError(null);
      if (result.run_shifted && result.delivery_run_id) {
        setFormData((prev) => ({ ...prev, delivery_run_id: String(result.delivery_run_id), delivery_run_date: result.delivery_run_date }));
        showToast('info', `The selected run is closed. Your delivery is shifted to ${result.delivery_run_date} at ${result.delivery_run_time}.`);
      }
    }).catch((err) => {
      if (!current) return;
      const message = extractErrorMessage(err, t('checkoutError'));
      setQuoteError(message);
      setBackendError(message);
    }).finally(() => {
      if (current) setQuoteLoading(false);
    });
    return () => { current = false; };
  }, [cartId, quoteInput, appliedCoupon, showToast, t]);

  useEffect(() => {
    fetchCheckoutData();
  }, [fetchCheckoutData]);

  // ─── Coupon handlers ──────────────────────────────────────────────────
  const handleApplyCoupon = useCallback(async (couponCode) => {
    try {
      const result = await getCartSummary(couponCode, quoteInput);
      if (!result.coupon_valid) {
        throw new Error(result.coupon_message || 'Coupon code is invalid.');
      }
      setSummary(result);
      setAppliedCoupon({
        coupon_code: couponCode,
        discount_amount: result.coupon_savings
      });
      showToast('success', result.coupon_message || 'Coupon applied successfully!');
    } catch (err) {
      showToast('error', err.message || 'Failed to apply coupon.');
      throw err;
    }
  }, [showToast, quoteInput]);

  const handleRemoveCoupon = useCallback(async () => {
    setAppliedCoupon(null);
    try {
      const summaryData = await getCartSummary('', quoteInput);
      setSummary(summaryData);
      showToast('info', 'Coupon removed');
    } catch (err) {
      console.error('Failed to reset cart summary after coupon removal:', err.message);
    }
  }, [showToast, quoteInput]);

  // Field validation rules
  const validateField = useCallback((id, value) => {
    switch (id) {
      case 'name':
        if (!value || !value.trim()) return t('fullNameRequired');
        if (value.trim().length < 3) return t('fullNameMin');
        return null;
      case 'phone':
        if (!value) return t('mobileRequired');
        if (!/^\d{10}$/.test(value)) return t('mobileDigits');
        return null;
      case 'email':
        if (!value || !value.trim()) return null;
        {
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          if (!emailRegex.test(value.trim())) return t('emailInvalid');
        }
        return null;
      case 'addressLine1':
        if (!value || !value.trim()) return t('addressRequired');
        return null;
      case 'delivery_area_id':
        if (!value) return t('villageRequired');
        return null;
      case 'delivery_run_id':
        if (!value) return t('deliveryRunRequired');
        return null;
      default:
        return null;
    }
  }, [t]);

  // Form-wide validity checks (determines Place Order button state)
  const isValid = useMemo(() => {
    if (formData.fulfillment_method === 'pickup' && !pickup) return false;
    if (!paymentMethodAvailable || quoteLoading || quoteError) return false;
    const requiredFields = ['name', 'phone'];
    if (formData.fulfillment_method === 'delivery') {
      requiredFields.push('addressLine1', 'delivery_area_id', 'delivery_run_id');
      if (!/^\d{6}$/.test(String(formData.delivery_pincode || '')) || !deliveryOptions.delivery_enabled) return false;
    }
    for (const field of requiredFields) {
      const val = formData[field];
      if (!val || validateField(field, val) !== null) {
        return false;
      }
    }
    if (formData.email && validateField('email', formData.email) !== null) return false;
    return true;
  }, [formData, pickup, validateField, deliveryOptions.delivery_enabled, paymentMethodAvailable, quoteLoading, quoteError]);

  // Input change handler
  const handleInputChange = (e) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));

    if (CHECKOUT_STORAGE_KEYS[id]) {
      writeCheckoutDraft(CHECKOUT_STORAGE_KEYS[id], value);
    }
    
    // Clear errors dynamically
    const errorMsg = validateField(id, value);
    setErrors((prev) => ({ ...prev, [id]: errorMsg }));
  };

  // Payment method selection change
  const handlePaymentChange = (methodId) => {
    setFormData((prev) => ({ ...prev, paymentMethod: methodId }));
  };

  // Submit order action
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (submitting) return;

    // The sticky mobile action bar submits this form from outside its DOM
    // subtree, and keyboard submission can bypass a disabled submit button.
    // Keep the same guard in the handler so an incomplete or empty checkout
    // can never reach the order API.
    if (items.length === 0) {
      showToast('error', t('checkoutValidationError'));
      return;
    }

    if (formData.fulfillment_method === 'pickup' && !pickup) return showToast('error',t('checkoutValidationError'));
    // Final validation block
    const formErrors = {};
    const requiredFields = ['name', 'phone'];
    if (formData.fulfillment_method === 'delivery') requiredFields.push('addressLine1', 'delivery_area_id', 'delivery_run_id');
    
    requiredFields.forEach((field) => {
      const err = validateField(field, formData[field]);
      if (err) formErrors[field] = err;
    });
    if (formData.email && validateField('email', formData.email)) {
      formErrors.email = validateField('email', formData.email);
    }

    if (Object.keys(formErrors).length > 0) {
      setErrors(formErrors);
      showToast('error', t('checkoutValidationError'));
      return;
    }

    if (!paymentMethodAvailable) {
      setBackendError(paymentConfigLoadFailed
        ? t('paymentConfigLoadError')
        : paymentConfigLoading
          ? t('loadingPaymentOptions')
          : t('noPaymentMethods'));
      return;
    }

    if (!isValid) {
      showToast('error', t('checkoutValidationError'));
      return;
    }

    setSubmitting(true);
    setBackendError(null);

    const startTime = Date.now();

    const chosenArea = deliveryOptions.areas.find((area) => String(area.delivery_area_id) === String(formData.delivery_area_id));
    const combinedAddress = formData.fulfillment_method === 'delivery'
      ? [formData.addressLine1.trim(), formData.delivery_landmark?.trim(), chosenArea?.village_name, formData.delivery_pincode].filter(Boolean).join(', ')
      : '';

    try {
      const response = await placeOrder({
        cart_id: cartId,
        name: formData.name.trim(),
        email: formData.email.trim(),
        address: combinedAddress,
        phone: formData.phone.trim(),
        paymentMethod: formData.paymentMethod,
        fulfillment_method: formData.fulfillment_method,
        ...(formData.fulfillment_method === 'pickup' ? { pickup_date:pickup.pickup_date, pickup_time:pickup.pickup_time } : {}),
        substitution_preference: formData.substitution_preference,
        delivery_area_id: formData.fulfillment_method === 'delivery' ? Number(formData.delivery_area_id) : undefined,
        delivery_village: chosenArea?.village_name,
        delivery_landmark: formData.delivery_landmark?.trim() || '',
        delivery_pincode: formData.delivery_pincode,
        delivery_run_id: formData.fulfillment_method === 'delivery' ? Number(formData.delivery_run_id) : undefined,
        delivery_run_date: formData.delivery_run_date,
        notes: formData.notes?.trim() || '',
        ...(appliedCoupon ? { coupon_code: appliedCoupon.coupon_code } : {})
      });
      if (response?.order_id == null || String(response.order_id).trim() === '') {
        throw new Error(t('orderSubmitFailed'));
      }

      // Ensure the processing loader is visible for at least 900ms
      const duration = Date.now() - startTime;
      const remainingDelay = Math.max(0, 900 - duration);
      if (remainingDelay > 0) {
        await new Promise((resolve) => setTimeout(resolve, remainingDelay));
      }

      resetCart();
      clearCheckoutDraft();
      const orderId = response.order_id;
      trackEvent(formData.paymentMethod === 'COD' ? 'purchase_complete' : 'checkout_order_created', {
        metadata: {
          order_id: orderId,
          total_amount: summary.final_total
        }
      });

      if (formData.paymentMethod === 'COD') {
        showToast('success', 'Order placed successfully!');
        navigate(`/order-success/${orderId}`, { replace: true });
      } else {
        showToast('info', 'Redirecting to payment gateway...');
        navigate(`/payment/${orderId}`, { replace: true });
      }
    } catch (err) {
      if (err.response?.data?.code === 'PICKUP_CONFLICT') {
        setPickup(null);
        getDeliveryOptions().then(setDeliveryOptions).catch(()=>{});
      }
      const shifted = err.response?.data?.delivery_run;
      if (err.response?.data?.code === 'DELIVERY_RUN_SHIFTED' && shifted) {
        setFormData((prev) => ({ ...prev, delivery_run_id: String(shifted.delivery_run_id), delivery_run_date: shifted.date }));
        showToast('info', `${err.response.data.message} New run: ${shifted.date} at ${shifted.time}.`);
      }
      setBackendError(extractErrorMessage(err, t('orderSubmitFailed')));
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <PageLayout>
        <div className="checkout-page__loading">
          <Spinner size="lg" />
          <p className="checkout-page__loading-text">{t('checkoutLoading')}</p>
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout>
        <div className="checkout-page__error">
          <ErrorState message={error} onRetry={fetchCheckoutData} />
        </div>
      </PageLayout>
    );
  }

  // Guard: if empty cart, redirect to cart page
  if (items.length === 0) {
    return <Navigate to={ROUTES.CART} replace />;
  }

  return (
    <PageLayout>
      <div className="lovable-checkout-page">
        <div className="checkout-page container">
          {/* Visual progress stepper */}
          <div className="checkout-stepper">
            <div className="checkout-stepper__step checkout-stepper__step--completed">
              <span className="checkout-stepper__icon">✓</span>
              <Link to={ROUTES.CART} className="checkout-stepper__label">{t('checkoutStepCart')}</Link>
            </div>
            <div className="checkout-stepper__line checkout-stepper__line--completed"></div>
            <div className="checkout-stepper__step checkout-stepper__step--active">
              <span className="checkout-stepper__icon">●</span>
                <span className="checkout-stepper__label">{t('checkoutHeader')}</span>
            </div>
            <div className="checkout-stepper__line"></div>
            <div className="checkout-stepper__step checkout-stepper__step--upcoming">
              <span className="checkout-stepper__icon">○</span>
              <span className="checkout-stepper__label">{t('orderPlacedStep')}</span>
            </div>
          </div>

          {/* Restructured Header area */}
          <div className="checkout-page__header">
            <div className="checkout-page__header-left">
              <h1 className="checkout-page__title">{t('checkoutPageTitle')}</h1>
              <p className="checkout-page__subtitle">
                {t('checkoutReviewPrompt')}
              </p>
            </div>
            <div className="checkout-page__header-right">
              <Link to={ROUTES.CART} className="checkout-page__back-link">
                &larr; {t('returnToCart')}
              </Link>
            </div>
          </div>

          {/* Backend Error Banner */}
          {backendError && (
            <div className="checkout-page__error-banner" role="alert">
              <AlertCircle size={16} className="checkout-page__error-icon" style={{ marginRight: '8px', flexShrink: 0 }} />
              <p className="checkout-page__error-message">{backendError}</p>
            </div>
          )}

          <div className="checkout-page__content">
            {/* Left Column: Form Sections */}
            <div className="checkout-page__form-wrap">
              <form id="checkout-form" onSubmit={handleSubmit} noValidate>
                <CheckoutCustomerForm
                  formData={formData}
                  errors={errors}
                  onChange={handleInputChange}
                  submitting={submitting}
                  deliveryOptions={deliveryOptions}
                />
              </form>

              <section className="checkout-substitution ap-card" aria-labelledby="checkout-substitution-title">
                <h2 id="checkout-substitution-title">{t('itemUnavailable')}</h2>
                <label className="checkout-substitution__option">
                  <input type="radio" name="substitution_preference" value="contact_first"
                    checked={formData.substitution_preference === 'contact_first'} onChange={() => setFormData((prev) => ({ ...prev, substitution_preference: 'contact_first' }))} />
                  <span><strong>{t('contactFirst')}</strong><small>{t('contactFirstHelp')}</small></span>
                </label>
                <label className="checkout-substitution__option">
                  <input type="radio" name="substitution_preference" value="no_substitutes"
                    checked={formData.substitution_preference === 'no_substitutes'} onChange={() => setFormData((prev) => ({ ...prev, substitution_preference: 'no_substitutes' }))} />
                  <span><strong>{t('doNotSubstitute')}</strong><small>{t('doNotSubstituteHelp')}</small></span>
                </label>
              </section>

              {formData.fulfillment_method==='pickup' && <PickupSelect slots={deliveryOptions.pickups} value={pickup} onChange={setPickup} disabled={submitting}/>}
              <CheckoutDeliveryCard summary={summary} fulfillmentMethod={formData.fulfillment_method} />

              <CheckoutPaymentSelector
                selectedMethod={formData.paymentMethod}
                fulfillmentMethod={formData.fulfillment_method}
                onChange={handlePaymentChange}
                onAvailabilityChange={handlePaymentAvailability}
              />
            </div>

            {/* Right Column: Order Summary */}
            <div className="checkout-page__summary-wrap">
              {!submitting&&!quoteLoading&&<div className="shopping-page promo-area"><Offers language={language} offers={summary.offers} code={appliedCoupon?.coupon_code} apply={code=>handleApplyCoupon(code).catch(()=>{})}/></div>}
              <CouponInput
                onApply={handleApplyCoupon}
                onRemove={handleRemoveCoupon}
                appliedCoupon={appliedCoupon}
                disabled={submitting}
              />
              <OrderSummary
                items={items}
                summary={summary}
                submitting={submitting}
                isValid={isValid}
                appliedCoupon={appliedCoupon}
              />
            </div>
          </div>
        </div>

        {/* Mobile Sticky Checkout Action Bar */}
        <div className="checkout-page__mobile-sticky">
          <div className="checkout-page__mobile-sticky-content container">
            <div className="checkout-page__mobile-sticky-info">
              <span className="checkout-page__mobile-sticky-label">{t('grandTotal')}</span>
              <span className="checkout-page__mobile-sticky-val">{formatCurrency(summary.final_total)}</span>
            </div>
            <button
              type="submit"
              form="checkout-form"
              className="btn btn--primary checkout-page__mobile-sticky-btn"
              disabled={!isValid || submitting}
            >
              {submitting ? t('processingOrder') : t('placeOrder')}
            </button>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
