import { GuestBasket } from './GuestBasket.jsx';
import { readBasket } from '../../lib/guestBasket.js';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { PageLayout } from '../../components/layout/PageLayout/index.jsx';
import { CartItemList } from './components/CartItemList/index.jsx';
import {Offers} from '../../Deals';
import { CartSummary } from './components/CartSummary/index.jsx';
import { DeliveryOptions } from './components/DeliveryOptions.jsx';
import { Spinner } from '../../components/ui/Spinner/index.jsx';
import { ErrorState } from '../../components/ui/ErrorState/index.jsx';
import { CartRecommendations } from './components/CartRecommendations.jsx';
import { EmptyCart } from './components/EmptyCart.jsx';
import { StickyCheckoutBar } from './components/StickyCheckoutBar.jsx';
import { useCart } from '../../hooks/useCart.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useToast } from '../../hooks/useToast.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useLanguage } from '../../context/useLanguage.js';
import { ROUTES } from '../../constants/routes.js';
import {
  getCarts,
  getCartItemsById,
  updateCartItem,
  deleteCartItem,
  createCart,
  addCartItem,
  getCartSummary
} from '../../services/cartService.js';
import { getProducts } from '../../services/productService.js';
import { extractErrorMessage } from '../../utils/extractErrorMessage.js';
import './index.css';

/**
 * Cart page — orchestrates fetching the active cart, loading its items,
 * loading saved for later items, and coordinating cart operations.
 */
export default function Cart() {
  const { isAuthenticated } = useAuth();
  return !isAuthenticated || readBasket().length ? <GuestBasket signedIn={isAuthenticated} /> : <AccountCart />;
}

function AccountCart() {
  const { t, language } = useLanguage();
  useDocumentTitle(t('cartTitle'));

  const { cartId, setCartId, setItemCount } = useCart();
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();

  // Data states
  const [items, setItems] = useState([]);
  const itemsRef = useRef([]);
  const pendingItemIdsRef = useRef(new Set());
  const summaryRequestRef = useRef(0);
  const [pendingItemIds, setPendingItemIds] = useState(new Set());
  const [productCatalog, setProductCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Action states
  const [isAddingRecommended, setIsAddingRecommended] = useState(null);

  // Pricing Summary & Coupon states (Phase 5F)
  const [summary, setSummary] = useState({
    original_price: 0,
    subtotal: 0,
    discount_amount: 0,
    coupon_savings: 0,
    shipping_fee: 0,
    tax_amount: 0,
    final_total: 0
  });
  const [appliedCouponCode, setAppliedCouponCode] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState(null);

  const applyItems = useCallback((nextItems) => {
    itemsRef.current = nextItems;
    setItems(nextItems);
    setItemCount(nextItems.reduce((sum, item) => sum + item.quantity, 0));
  }, [setItemCount]);

  const lockItem = useCallback((cartItemId) => {
    if (pendingItemIdsRef.current.has(cartItemId)) return false;
    const next = new Set(pendingItemIdsRef.current);
    next.add(cartItemId);
    pendingItemIdsRef.current = next;
    setPendingItemIds(next);
    return true;
  }, []);

  const unlockItem = useCallback((cartItemId) => {
    const next = new Set(pendingItemIdsRef.current);
    next.delete(cartItemId);
    pendingItemIdsRef.current = next;
    setPendingItemIds(next);
  }, []);

  const fetchCartSummary = useCallback(async (coupon = '') => {
    if (!isAuthenticated) return;
    const requestId = ++summaryRequestRef.current;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const summaryData = await getCartSummary(coupon);
      if (requestId !== summaryRequestRef.current) return;
      setSummary(summaryData);
    } catch (err) {
      if (requestId !== summaryRequestRef.current) return;
      setSummaryError(extractErrorMessage(err, 'Cart totals could not be refreshed. Retry before checkout.'));
    } finally {
      if (requestId === summaryRequestRef.current) setSummaryLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (items.length > 0) {
      fetchCartSummary(appliedCouponCode);
    } else {
      summaryRequestRef.current += 1;
      setSummaryLoading(false);
      setSummaryError(null);
      setSummary({
        original_price: 0,
        subtotal: 0,
        discount_amount: 0,
        coupon_savings: 0,
        shipping_fee: 0,
        tax_amount: 0,
        final_total: 0
      });
    }
  }, [items, appliedCouponCode, fetchCartSummary]);

  // Fetch active cart and cart items in parallel with the current catalog.
  const fetchCartDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let activeCartId = cartId;

      // 1. If we don't have cartId in context, find it from the server
      if (!activeCartId && isAuthenticated) {
        const carts = await getCarts();
        const cartsList = Array.isArray(carts) ? carts : carts?.carts ?? [];
        const active = cartsList.find((c) => c.status === 'active');
        if (active) {
          activeCartId = active.cart_id;
          setCartId(activeCartId);
        }
      }

      // 2. Fetch cart items and product details in parallel.
      const cartPromise = activeCartId ? getCartItemsById(activeCartId) : Promise.resolve([]);
      // Product details enrich the cart but are not required to restore it.
      // Keep the cart usable from its stored item snapshot if the catalog is down.
      const productsPromise = getProducts({ limit: 100 }).catch(() => []);

      const [cartItems, productsList] = await Promise.all([
        cartPromise,
        productsPromise
      ]);

      const rawItems = Array.isArray(cartItems) ? cartItems : [];
      const products = Array.isArray(productsList) ? productsList : (productsList?.items ?? productsList?.products ?? []);
      setProductCatalog(products);

      // 3. Merge cart item unit details with product catalog data
      const mergedItems = rawItems.map((item) => {
        const prod = products.find((p) => p.product_id === item.product_id);
        return {
          ...item,
          product_name: prod?.product_name || item.product_name,
          product_name_hi: prod?.product_name_hi || item.product_name_hi,
          product_name_mr: prod?.product_name_mr || item.product_name_mr,
          image_url: prod?.image_url || item.image_url,
          brand: prod?.brand || item.brand,
          category_id: prod?.category_id || item.category_id,
          average_rating: prod?.average_rating,
          reviews_count: prod?.reviews_count,
        };
      });

      setItems(mergedItems);
      itemsRef.current = mergedItems;
      
      const totalCount = mergedItems.reduce((sum, item) => sum + item.quantity, 0);
      setItemCount(totalCount);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load cart items.'));
    } finally {
      setLoading(false);
    }
  }, [cartId, setCartId, setItemCount, isAuthenticated]);

  useEffect(() => {
    fetchCartDetails();
  }, [fetchCartDetails]);

  // Handle quantity update with optimistic state update
  const handleUpdateQuantity = useCallback(async (cartItemId, newQty) => {
    if (!lockItem(cartItemId)) return;
    const previousItem = itemsRef.current.find((item) => item.cart_item_id === cartItemId);
    if (!previousItem) { unlockItem(cartItemId); return; }
    applyItems(itemsRef.current.map((item) => item.cart_item_id === cartItemId ? { ...item, quantity: newQty } : item));

    try {
      await updateCartItem(cartItemId, newQty);
    } catch {
      showToast('error', 'Failed to update quantity.');
      // Roll back only this row so another row's successful change is kept.
      applyItems(itemsRef.current.map((item) => item.cart_item_id === cartItemId ? previousItem : item));
    } finally {
      unlockItem(cartItemId);
      // The automatic quote may have raced the cart write while it was optimistic.
      await fetchCartSummary(appliedCouponCode);
    }
  }, [appliedCouponCode, applyItems, fetchCartSummary, lockItem, showToast, unlockItem]);

  // Handle item removal with optimistic state update
  const handleRemoveItem = useCallback(async (cartItemId) => {
    if (!lockItem(cartItemId)) return;
    const previousItems = itemsRef.current;
    const removedItem = previousItems.find((item) => item.cart_item_id === cartItemId);
    const removedIndex = previousItems.findIndex((item) => item.cart_item_id === cartItemId);
    if (!removedItem) { unlockItem(cartItemId); return; }
    applyItems(previousItems.filter((item) => item.cart_item_id !== cartItemId));

    try {
      await deleteCartItem(cartItemId);
      showToast('success', 'Item removed from cart.');
    } catch {
      showToast('error', 'Failed to remove item from cart.');
      // Restore only the removed row, preserving other concurrent row changes.
      const currentItems = itemsRef.current.filter((item) => item.cart_item_id !== cartItemId);
      const nextNeighbor = previousItems.slice(removedIndex + 1).find((item) =>
        currentItems.some((currentItem) => currentItem.cart_item_id === item.cart_item_id)
      );
      const previousNeighbor = previousItems.slice(0, removedIndex).reverse().find((item) =>
        currentItems.some((currentItem) => currentItem.cart_item_id === item.cart_item_id)
      );
      const nextIndex = nextNeighbor
        ? currentItems.findIndex((item) => item.cart_item_id === nextNeighbor.cart_item_id)
        : previousNeighbor
          ? currentItems.findIndex((item) => item.cart_item_id === previousNeighbor.cart_item_id) + 1
          : 0;
      currentItems.splice(nextIndex, 0, removedItem);
      applyItems(currentItems);
    } finally {
      unlockItem(cartItemId);
      // Refresh after the server mutation settles so totals reflect persisted cart state.
      await fetchCartSummary(appliedCouponCode);
    }
  }, [appliedCouponCode, applyItems, fetchCartSummary, lockItem, showToast, unlockItem]);

  // Add recommended product to cart (Home-style handler)
  const handleRecommendAddToCart = useCallback(async (product) => {
    if (!isAuthenticated) {
      showToast('info', 'Please log in to add items to your cart.');
      return;
    }
    setIsAddingRecommended(product.product_id);
    try {
      let activeCartId = cartId;
      if (!activeCartId) {
        const newCart = await createCart();
        activeCartId = newCart.cart_id ?? newCart.id;
        setCartId(activeCartId);
      }
      await addCartItem({ cart_id: activeCartId, product_id: product.product_id, quantity: 1 });
      showToast('success', `${product.product_name} added to cart!`);
      await fetchCartDetails();
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to add item to cart.'));
    } finally {
      setIsAddingRecommended(null);
    }
  }, [isAuthenticated, cartId, setCartId, fetchCartDetails, showToast]);

  // Compute total item count from cart items
  const totalCount = useMemo(() => items.reduce((sum, item) => sum + item.quantity, 0), [items]);

  if (loading) {
    return (
      <PageLayout>
        <div className="cart-page__loading">
          <Spinner size="lg" />
          <p className="cart-page__loading-text">{t('loadingCart')}</p>
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout>
        <div className="cart-page__error">
          <ErrorState message={error} onRetry={fetchCartDetails} />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <div className="lovable-cart-page">
        <div className="cart-page container">
          {/* Breadcrumb Navigation */}
          <nav className="cart-breadcrumbs" aria-label="Breadcrumb">
            <Link to={ROUTES.HOME} className="cart-breadcrumbs__link">{t('home')}</Link>
            <span className="cart-breadcrumbs__separator">&gt;</span>
            <Link to={ROUTES.HOME} className="cart-breadcrumbs__link">{t('shop')}</Link>
            <span className="cart-breadcrumbs__separator">&gt;</span>
            <span className="cart-breadcrumbs__current" aria-current="page">{t('cart')}</span>
          </nav>

          {/* Restructured Header area */}
          <div className="cart-page__header">
            <div className="cart-page__header-left">
              <h1 className="cart-page__title">{t('cartTitle')}</h1>
              {items.length > 0 && (
                <p className="cart-page__subtitle">
                  {t('cartItemsReady').replace('{count}', String(totalCount))}
                </p>
              )}
            </div>
            <div className="cart-page__header-right">
              <Link to={ROUTES.HOME} className="cart-page__continue-link">
              {t('browseGroceries')} &rarr;
              </Link>
            </div>
          </div>

          {items.length === 0 ? (
            <div className="cart-page__empty-wrap">
              <EmptyCart />
              
              <CartRecommendations
                products={productCatalog}
                cartItems={items}
                onAddToCart={handleRecommendAddToCart}
                isAddingProductId={isAddingRecommended}
              />
            </div>
          ) : (
            <>
              <div className="cart-page__content">
                {/* Left Area (70%): Cart items, Delivery, Saved for Later */}
                <div className="cart-page__list-wrap">
                  <CartItemList
                    items={items}
                    onUpdateQuantity={handleUpdateQuantity}
                    onRemoveItem={handleRemoveItem}
                    pendingItemIds={pendingItemIds}
                  />

                  {/* Delivery options section */}
                  <DeliveryOptions />

                </div>

                {/* Right Area (30%): Sticky Order Summary panel */}
                <div className="cart-page__summary-wrap">
                  <div className="shopping-page promo-area">
                    <Offers offers={summary?.offers} language={language} code={appliedCouponCode} apply={setAppliedCouponCode}/>
                    {Number(summary?.savings_total)>0&&<strong>{language==='mr'?'एकूण बचत':language==='hi'?'कुल बचत':'Total savings'} ₹{summary.savings_total}</strong>}
                  </div>
                  <CartSummary
                    items={items}
                    cartId={cartId}
                    summary={summary}
                    appliedCouponCode={appliedCouponCode}
                    summaryLoading={summaryLoading}
                    summaryError={summaryError}
                    onRetrySummary={() => fetchCartSummary(appliedCouponCode)}
                    onApplyCoupon={async (code) => {
                      const result = await getCartSummary(code);
                      if (!result.coupon_valid) {
                        throw new Error(result.coupon_message || 'Coupon code is invalid.');
                      }
                      setSummary(result);
                      setSummaryError(null);
                      setSummaryLoading(false);
                      setAppliedCouponCode(code);
                    }}
                    onRemoveCoupon={() => {
                      setAppliedCouponCode('');
                      setSummaryError(null);
                    }}
                  />
                </div>
              </div>

              {/* Recommendations below items on desktop/mobile */}
              <CartRecommendations
                products={productCatalog}
                cartItems={items}
                onAddToCart={handleRecommendAddToCart}
                isAddingProductId={isAddingRecommended}
              />

              {/* Mobile Sticky Bottom checkout bar */}
              <StickyCheckoutBar total={summary.final_total} items={items} loading={summaryLoading} disabled={summaryLoading || Boolean(summaryError)} />
            </>
          )}
        </div>
      </div>
    </PageLayout>
  );
}
