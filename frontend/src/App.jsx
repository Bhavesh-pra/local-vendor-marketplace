import AndroidUpdate from './pages/AndroidUpdate.jsx';
import Policy from './pages/Policy.jsx';
import { pages } from './policies.json';
import { useAuth } from './hooks/useAuth.js';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ToastContainer } from './components/ui/Toast/ToastContainer.jsx';
import { LanguageProvider } from './context/LanguageContext.jsx';
import { StoreProfileProvider } from './context/StoreProfileContext.jsx';
import { ProtectedRoute } from './components/ui/ProtectedRoute/index.jsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary/index.jsx';
import { useScrollRestoration } from './hooks/useScrollRestoration.js';
import { Spinner } from './components/ui/Spinner/index.jsx';
import { ROUTES } from './constants/routes.js';

// Eagerly loaded — critical first-render path
import Home from './pages/Home/index.jsx';

// ─── Lazy page modules — MUST be defined at module scope, never inside render ─
// Defining them here ensures React reuses the same lazy component across renders.
const LazyProductDetails = lazy(() => import('./pages/ProductDetails/index.jsx'));
const LazyOwner = lazy(() => import('./pages/OwnerPage.jsx'));
const LazyCare=lazy(()=>import('./pages/CarePage.jsx'));
const LazyClub=lazy(()=>import('./pages/ClubPage.jsx'));
const LazyShopping = lazy(() => import('./pages/ShoppingPage.jsx'));
const LazyLogin          = lazy(() => import('./pages/Login/index.jsx'));
const LazyRegister       = lazy(() => import('./pages/Register/index.jsx'));
const LazyCart           = lazy(() => import('./pages/Cart/index.jsx'));
const LazyCheckout       = lazy(() => import('./pages/Checkout/index.jsx'));
const LazyOrders         = lazy(() => import('./pages/Orders/index.jsx'));
const LazyOrderDetail    = lazy(() => import('./pages/OrderDetails/index.jsx'));
const LazyProfile        = lazy(() => import('./pages/Profile/index.jsx'));
const LazyOrderSuccess   = lazy(() => import('./pages/OrderSuccess/index.jsx'));
const LazyNotifications  = lazy(() => import('./pages/Notifications/index.jsx'));
const LazyNotFound       = lazy(() => import('./pages/NotFound/index.jsx'));
const LazyPayment        = lazy(() => import('./pages/Checkout/components/PaymentPage.jsx'));
const LazyWalletDashboard = lazy(() => import('./pages/Customer/WalletDashboard/index.jsx'));

// Admin pages
const LazyAdminLayout    = lazy(() => import('./pages/Admin/AdminLayout/index.jsx'));
const LazyAdminDashboard = lazy(() => import('./pages/Admin/Dashboard/index.jsx'));
const LazyAdminProductList = lazy(() => import('./pages/Admin/Products/ProductList/index.jsx'));
const LazyAdminCreateProduct = lazy(() => import('./pages/Admin/Products/CreateProduct/index.jsx'));
const LazyAdminEditProduct = lazy(() => import('./pages/Admin/Products/EditProduct/index.jsx'));
const LazyAdminOrders      = lazy(() => import('./pages/Admin/Orders/index.jsx'));
const LazyAdminOrderDetail = lazy(() => import('./pages/Admin/Orders/OrderDetail/index.jsx'));
const LazyAdminRequests    = lazy(() => import('./pages/Admin/Requests/index.jsx'));
const LazyAdminReturns     = lazy(() => import('./pages/Admin/Returns/index.jsx'));
const LazyAdminAnalytics   = lazy(() => import('./pages/Admin/Analytics/index.jsx'));
const LazyAdminCustomers   = lazy(() => import('./pages/Admin/Customers/index.jsx'));
const LazyAdminUdhari      = lazy(() => import('./pages/Admin/Udhari/index.jsx'));
const LazyAdminCustomerDetail = lazy(() => import('./pages/Admin/Customers/CustomerDetail/index.jsx'));
const LazyAdminReviews     = lazy(() => import('./pages/Admin/Reviews/index.jsx'));
const LazyAdminCoupons     = lazy(() => import('./pages/Admin/Coupons/index.jsx'));
const LazyAdminInventory   = lazy(() => import('./pages/Admin/Inventory/index.jsx'));
const LazyAdminSettings    = lazy(() => import('./pages/Admin/Settings/index.jsx'));
const LazyAdminDelivery    = lazy(() => import('./pages/Admin/DeliverySettings/index.jsx'));
const LazyAdminPurchaseOrders = lazy(() => import('./pages/Admin/PurchaseOrders/index.jsx'));
const LazyAdminSupplierPerformance = lazy(() => import('./pages/Admin/SupplierPerformance/index.jsx'));
const LazyAdminInventoryForecast = lazy(() => import('./pages/Admin/InventoryForecast/index.jsx'));
const LazyAdminOperationsMetrics = lazy(() => import('./pages/Admin/OperationsMetrics/index.jsx'));
const LazyAdminFinance      = lazy(() => import('./pages/Admin/FinanceDashboard/index.jsx'));
const LazySupplierPurchaseOrders = lazy(() => import('./pages/Supplier/PurchaseOrders/index.jsx'));
const LazySupplierAnalytics = lazy(() => import('./pages/Supplier/Analytics/index.jsx'));

// ─── Loading fallback ──────────────────────────────────────────────────────────
function PageLoadingFallback() {
  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: 'var(--color-text-muted)',
    }}>
      <Spinner size="lg" />
    </div>
  );
}

// ─── Lazy route wrapper — Suspense + ErrorBoundary per route ───────────────────
function LazyRoute({ element: Element }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoadingFallback />}>
        <Element />
      </Suspense>
    </ErrorBoundary>
  );
}

// ─── Route tree ───────────────────────────────────────────────────────────────
function AppRoutes() {
  const { isAuthenticated } = useAuth();
  useScrollRestoration();

  return (
    <Routes>
      {/* Public routes */}
      <Route path={ROUTES.HOME}            element={<Home />} />
      <Route path="/products"              element={<Home />} />
      {Object.keys(pages).map(slug => <Route key={slug} path={'/'+slug} element={<Policy slug={slug} />} />)}
      <Route path="/android-update" element={<AndroidUpdate />} />
      <Route path="/search" element={<Home />} />
      <Route path="/categories/:categorySlug" element={<Home />} />
      <Route path={ROUTES.PRODUCT_DETAILS} element={<LazyRoute element={LazyProductDetails} />} />
      <Route path={ROUTES.LOGIN}           element={<LazyRoute element={LazyLogin} />} />
      <Route path={ROUTES.REGISTER}        element={<LazyRoute element={LazyRegister} />} />

      <Route path={ROUTES.CART} element={<LazyRoute element={LazyCart} />} />

      <Route path={ROUTES.CHECKOUT} element={
        <LazyRoute element={isAuthenticated ? LazyCheckout : LazyCart} />
      } />

      {/* Customer-protected routes */}
      <Route element={<ProtectedRoute />}>
        <Route path="/care" element={<LazyRoute element={LazyCare} />} />
        <Route path="/club" element={<LazyRoute element={LazyClub} />} />
        <Route path="/shopping" element={<LazyRoute element={LazyShopping} />} />
        <Route path={ROUTES.ORDERS}   element={<LazyRoute element={LazyOrders} />} />
        <Route path={ROUTES.ORDER_DETAILS} element={<LazyRoute element={LazyOrderDetail} />} />
        <Route path={ROUTES.PROFILE}  element={<LazyRoute element={LazyProfile} />} />
        <Route path={ROUTES.ORDER_SUCCESS} element={<LazyRoute element={LazyOrderSuccess} />} />
        <Route path={ROUTES.NOTIFICATIONS} element={<LazyRoute element={LazyNotifications} />} />
        <Route path={ROUTES.PAYMENT}       element={<LazyRoute element={LazyPayment} />} />
        <Route path={ROUTES.CUSTOMER_WALLET} element={<LazyRoute element={LazyWalletDashboard} />} />
      </Route>

      {/* Shared Admin & Supplier dashboard routes */}
      <Route element={<ProtectedRoute allowedRoles={['admin', 'supplier']} />}>
        <Route path={ROUTES.ADD_PRODUCT} element={<Navigate to={ROUTES.ADMIN_PRODUCTS_CREATE} replace />} />
        <Route element={<LazyRoute element={LazyAdminLayout} />}>
          <Route path={ROUTES.ADMIN_PRODUCTS}        element={<LazyRoute element={LazyAdminProductList} />} />
          <Route path={ROUTES.ADMIN_PRODUCTS_CREATE} element={<LazyRoute element={LazyAdminCreateProduct} />} />
          <Route path={ROUTES.ADMIN_PRODUCTS_EDIT}   element={<LazyRoute element={LazyAdminEditProduct} />} />
        </Route>
      </Route>

      {/* Supplier-only pages use supplier-scoped APIs. */}
      <Route element={<ProtectedRoute allowedRoles={['supplier']} />}>
        <Route element={<LazyRoute element={LazyAdminLayout} />}>
          <Route path={ROUTES.SUPPLIER_PURCHASE_ORDERS} element={<LazyRoute element={LazySupplierPurchaseOrders} />} />
          <Route path={ROUTES.SUPPLIER_ANALYTICS} element={<LazyRoute element={LazySupplierAnalytics} />} />
        </Route>
      </Route>

      {/* Admin-only dashboard routes */}
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route path="/owner" element={<LazyRoute element={LazyOwner} />} />
        <Route element={<LazyRoute element={LazyAdminLayout} />}>
          <Route path={ROUTES.ADMIN}                 element={<LazyRoute element={LazyAdminDashboard} />} />
          <Route path={ROUTES.ADMIN_ANALYTICS}       element={<LazyRoute element={LazyAdminAnalytics} />} />
          <Route path={ROUTES.ADMIN_INVENTORY}       element={<LazyRoute element={LazyAdminInventory} />} />
          <Route path={ROUTES.ADMIN_ORDERS}          element={<LazyRoute element={LazyAdminOrders} />} />
          <Route path={ROUTES.ADMIN_ORDER_DETAIL}    element={<LazyRoute element={LazyAdminOrderDetail} />} />
          <Route path={ROUTES.ADMIN_REQUESTS}        element={<LazyRoute element={LazyAdminRequests} />} />
          <Route path={ROUTES.ADMIN_RETURNS}         element={<LazyRoute element={LazyAdminReturns} />} />
          <Route path={ROUTES.ADMIN_CUSTOMERS}       element={<LazyRoute element={LazyAdminCustomers} />} />
          <Route path={ROUTES.ADMIN_UDHARI}          element={<LazyRoute element={LazyAdminUdhari} />} />
          <Route path={ROUTES.ADMIN_CUSTOMER_DETAIL} element={<LazyRoute element={LazyAdminCustomerDetail} />} />
          <Route path={ROUTES.ADMIN_REVIEWS}         element={<LazyRoute element={LazyAdminReviews} />} />
          <Route path={ROUTES.ADMIN_COUPONS}         element={<LazyRoute element={LazyAdminCoupons} />} />
          <Route path={ROUTES.ADMIN_SETTINGS}        element={<LazyRoute element={LazyAdminSettings} />} />
          <Route path={ROUTES.ADMIN_DELIVERY}        element={<LazyRoute element={LazyAdminDelivery} />} />
          <Route path={ROUTES.ADMIN_PURCHASE_ORDERS} element={<LazyRoute element={LazyAdminPurchaseOrders} />} />
          <Route path={ROUTES.ADMIN_SUPPLIER_PERFORMANCE} element={<LazyRoute element={LazyAdminSupplierPerformance} />} />
          <Route path={ROUTES.ADMIN_INVENTORY_FORECAST}   element={<LazyRoute element={LazyAdminInventoryForecast} />} />
          <Route path={ROUTES.ADMIN_OPERATIONS_METRICS}   element={<LazyRoute element={LazyAdminOperationsMetrics} />} />
          <Route path={ROUTES.ADMIN_FINANCE}              element={<LazyRoute element={LazyAdminFinance} />} />
        </Route>
      </Route>

      {/* 404 */}
      <Route path={ROUTES.NOT_FOUND} element={<LazyRoute element={LazyNotFound} />} />
    </Routes>
  );
}

// ─── App root ─────────────────────────────────────────────────────────────────
export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
      <StoreProfileProvider>
      <AuthProvider>
        <CartProvider>
          <ToastProvider>
            <AppRoutes />
            <ToastContainer />
          </ToastProvider>
        </CartProvider>
      </AuthProvider>
      </StoreProfileProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}
