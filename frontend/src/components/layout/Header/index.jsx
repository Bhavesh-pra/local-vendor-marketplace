import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ShoppingCart, Menu, X, User, LogOut, Package, Bell, Wallet } from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth.js';
import { useCart } from '../../../hooks/useCart.js';
import { ROUTES } from '../../../constants/routes.js';
import { STORE } from '../../../config/store.js';
import { useLanguage } from '../../../context/useLanguage.js';
import { useStoreProfile } from '../../../context/useStoreProfile.js';
import { InstallApp } from '../Footer/InstallApp.jsx';
import { getNotifications, markAsRead, markAllAsRead } from '../../../services/notificationService.js';
import './index.css';

/**
 * Header — global navigation shell.
 *
 * Navigation: ShopCart Logo → Shop → Orders (auth) → Add Product (supplier/admin) → Cart → Profile
 * Mobile: hamburger toggle + slide-in drawer from right.
 */
export function Header() {
  const { isAuthenticated, user, role, clearUser } = useAuth();
  const { itemCount } = useCart();
  const { language, setLanguage, t } = useLanguage();
  const { profile } = useStoreProfile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const profileContainerRef = useRef(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationLoadError, setNotificationLoadError] = useState(false);
  const [notificationActionError, setNotificationActionError] = useState(false);
  const [bellDropdownOpen, setBellDropdownOpen] = useState(false);
  const bellContainerRef = useRef(null);

  const fetchHeaderNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      setNotificationLoadError(false);
      setNotificationLoading(false);
      return false;
    }
    setNotificationLoading(true);
    setNotificationLoadError(false);
    try {
      const payload = await getNotifications({ page: 1, limit: 5 });
      const validNotifications = Array.isArray(payload?.notifications) && payload.notifications.every((notification) => (
        notification &&
        (typeof notification.notification_id === 'string' || Number.isInteger(notification.notification_id)) &&
        typeof notification.title === 'string' &&
        typeof notification.message === 'string' &&
        typeof notification.is_read === 'boolean' &&
        !Number.isNaN(Date.parse(notification.created_at))
      ));
      if (!validNotifications || !Number.isInteger(payload?.unread_count) || payload.unread_count < 0) {
        throw new Error('Invalid notifications response');
      }
      const { notifications: list, unread_count } = payload;
      setNotifications(list);
      setUnreadCount(unread_count);
      return true;
    } catch {
      setNotificationLoadError(true);
      return false;
    } finally {
      setNotificationLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchHeaderNotifications();
  }, [fetchHeaderNotifications]);

  // Close bell dropdown on click outside
  useEffect(() => {
    if (!bellDropdownOpen) return;
    const handleClickOutside = (event) => {
      if (bellContainerRef.current && !bellContainerRef.current.contains(event.target)) {
        setBellDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [bellDropdownOpen]);

  // Close bell dropdown on Escape key
  useEffect(() => {
    if (!bellDropdownOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setBellDropdownOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [bellDropdownOpen]);

  const handleMarkAllRead = async () => {
    setNotificationActionError(false);
    try {
      await markAllAsRead();
    } catch {
      setNotificationActionError(true);
      return;
    }
    await fetchHeaderNotifications();
  };

  const handleNotifClick = async (notif) => {
    if (!notif.is_read) {
      setNotificationActionError(false);
      try {
        await markAsRead(notif.notification_id);
      } catch {
        setNotificationActionError(true);
        return;
      }
      await fetchHeaderNotifications();
    }
    setBellDropdownOpen(false);
  };

  const formatNotificationDate = (date) => {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) return '';
    const locale = language === 'mr' ? 'mr-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    return parsed.toLocaleString(locale);
  };

  // Close drawer on route change
  useEffect(() => {
    setDrawerOpen(false);
    setProfileMenuOpen(false);
    setBellDropdownOpen(false);
  }, [location.pathname]);

  // Track scroll position to adjust background blur / opacity
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 10);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close drawer on Escape key
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  // Close profile dropdown on click outside
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleClickOutside = (event) => {
      if (profileContainerRef.current && !profileContainerRef.current.contains(event.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [profileMenuOpen]);

  // Close profile dropdown on Escape key
  useEffect(() => {
    if (!profileMenuOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [profileMenuOpen]);

  // Prevent body scroll when drawer is open; compensate scrollbar width to avoid layout shift
  useEffect(() => {
    if (drawerOpen) {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    } else {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    };
  }, [drawerOpen]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const toggleDrawer = useCallback(() => setDrawerOpen((v) => !v), []);

  const isSupplierOrAdmin = role === 'supplier' || role === 'admin';

  return (
    <>
      {/* Skip to content */}
      <a href="#main-content" className="skip-link">{t('skipContent')}</a>

      <header className={`header ${isScrolled ? 'header--scrolled' : ''}`} role="banner">
        <div className="header__botanical-bg" aria-hidden="true">
          <svg
            className="header__botanical-wave"
            viewBox="0 0 1440 64"
            preserveAspectRatio="none"
            fill="none"
          >
            <path
              d="M0 44C220 12 420 56 680 30C940 4 1180 48 1440 18V64H0V44Z"
              fill="#F0F5E9"
              fillOpacity="0.65"
            />
          </svg>
          <svg
            className="header__botanical-leaves"
            viewBox="0 0 180 64"
            fill="none"
          >
            <path
              d="M174 8C152 14 134 28 124 46C144 46 164 32 174 8Z"
              fill="#4E8B62"
              fillOpacity="0.16"
            />
            <path
              d="M138 4C126 14 120 26 118 38C130 34 138 20 138 4Z"
              fill="#A3D977"
              fillOpacity="0.28"
            />
            <path
              d="M108 16C94 22 86 34 84 48C98 44 108 32 108 16Z"
              fill="#4E8B62"
              fillOpacity="0.12"
            />
          </svg>
        </div>
        <div className="header__inner container">

          {/* Left group: Brand + Nav */}
          <div className="header__left">
            <Link to={ROUTES.HOME} className="header__logo" aria-label={`${profile.storeName || STORE.name} home`}>
              <span className="header__basket" aria-hidden="true" />
              <span className="header__logo-text">{profile.storeName || 'HariOm'}</span>
              <span className="header__logo-short" aria-hidden="true">HariOm</span>
              <span className="header__logo-accent" aria-hidden="true" />
            </Link>

            {/* Desktop nav */}
            <nav className="header__nav" aria-label="Main navigation">
              <NavLink
                to={ROUTES.HOME}
                className={({ isActive }) =>
                  `header__nav-link ${isActive ? 'header__nav-link--active' : ''}`
                }
                aria-current={location.pathname === ROUTES.HOME ? 'page' : undefined}
              >
                {t('shop')}
              </NavLink>

              {isAuthenticated && (
                <NavLink
                  to={ROUTES.ORDERS}
                  className={({ isActive }) =>
                    `header__nav-link ${isActive ? 'header__nav-link--active' : ''}`
                  }
                >
                  {t('orders')}
                </NavLink>
              )}

              {isSupplierOrAdmin && (
                <NavLink
                  to={ROUTES.ADMIN_PRODUCTS}
                  className={({ isActive }) =>
                    `header__nav-link ${isActive ? 'header__nav-link--active' : ''}`
                  }
                >
                  {t('products')}
                </NavLink>
              )}
            </nav>
          </div>

          <InstallApp language={language} />
          <Link
            to={ROUTES.CART}
            className="header__action-btn header__cart-btn"
            aria-label={`${t('cart')}, ${itemCount}`}
          >
            <ShoppingCart size={23} aria-hidden="true" />
            {itemCount > 0 && (
              <span className="header__cart-badge" aria-hidden="true">
                {itemCount > 99 ? '99+' : itemCount}
              </span>
            )}
          </Link>

          {/* Desktop actions */}
          <div className="header__actions">
            <label className="header__language-select">
              <span className="sr-only">{t('language')}</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label={t('language')}>
                <option value="en">EN</option>
                <option value="mr">मराठी</option>
                <option value="hi">हिन्दी</option>
              </select>
            </label>
            {/* Notification Bell */}
            {isAuthenticated && (
              <div className="header__bell-container" ref={bellContainerRef}>
                <button
                  onClick={() => {
                    setNotificationActionError(false);
                    setBellDropdownOpen(!bellDropdownOpen);
                  }}
                  className={`header__action-btn header__bell-btn ${bellDropdownOpen ? 'header__bell-btn--active' : ''}`}
                  aria-label={`${t('notifications')}, ${unreadCount}`}
                  aria-expanded={bellDropdownOpen}
                  type="button"
                >
                  <Bell size={20} aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="header__bell-badge" aria-hidden="true">
                      {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                  )}
                </button>
                {bellDropdownOpen && (
                  <div className="header__bell-dropdown">
                    <div className="header__bell-header">
                      <h4 className="header__bell-title">{t('notifications')}</h4>
                      {unreadCount > 0 && (
                        <button
                          onClick={handleMarkAllRead}
                          className="header__bell-mark-all"
                          type="button"
                        >
                          {t('markAllRead')}
                        </button>
                      )}
                    </div>
                    <div className="header__bell-divider" />
                    {notificationActionError && (
                      <div className="header__bell-error" role="alert">{t('notificationUpdateError')}</div>
                    )}
                    <div className="header__bell-list">
                      {notificationLoading ? (
                        <div className="header__bell-empty" role="status">{t('loadingNotifications')}</div>
                      ) : notificationLoadError ? (
                        <div className="header__bell-empty header__bell-empty--error" role="alert">
                          <span>{t('notificationsLoadError')}</span>
                          <button type="button" onClick={fetchHeaderNotifications}>{t('tryAgain')}</button>
                        </div>
                      ) : notifications.length === 0 ? (
                        <div className="header__bell-empty">
                          {t('noNotifications')}
                        </div>
                      ) : (
                        notifications.map((notif) => (
                          <button
                            key={notif.notification_id}
                            onClick={() => handleNotifClick(notif)}
                            className={`header__bell-item ${!notif.is_read ? 'header__bell-item--unread' : ''}`}
                            type="button"
                          >
                            <div className="header__bell-item-status" />
                            <div className="header__bell-item-content">
                              <p className="header__bell-item-title">{notif.title}</p>
                              <p className="header__bell-item-msg">{notif.message}</p>
                              <span className="header__bell-item-time">
                                {formatNotificationDate(notif.created_at)}
                              </span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="header__bell-divider" />
                    <Link
                      to={ROUTES.NOTIFICATIONS}
                      className="header__bell-view-all"
                      onClick={() => setBellDropdownOpen(false)}
                    >
                      {t('viewAllNotifications')}
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Profile Menu Dropdown */}
            {isAuthenticated ? (
              <div className="header__profile-container" ref={profileContainerRef}>
                <button
                  onClick={() => setProfileMenuOpen(!profileMenuOpen)}
                  className={`header__action-btn header__profile-btn ${profileMenuOpen ? 'header__profile-btn--active' : ''}`}
                  aria-label="User profile menu"
                  aria-expanded={profileMenuOpen}
                  type="button"
                >
                  <User size={20} aria-hidden="true" />
                </button>
                {profileMenuOpen && (
                  <div className="header__profile-dropdown">
                    <div className="header__profile-info">
                      <p className="header__profile-welcome">{t('welcome')}</p>
                      <p className="header__profile-username">{user?.username}</p>
                      <span className="header__profile-role">{role}</span>
                    </div>
                    <div className="header__profile-divider" />
                    <Link
                      to={ROUTES.PROFILE}
                      className="header__dropdown-link"
                      onClick={() => setProfileMenuOpen(false)}
                    >
                      <User size={14} className="header__dropdown-icon" />
                      <span>{t('accountProfile')}</span>
                    </Link>
                    <Link
                      to={ROUTES.CUSTOMER_WALLET}
                      className="header__dropdown-link"
                      onClick={() => setProfileMenuOpen(false)}
                    >
                      <Wallet size={14} className="header__dropdown-icon" />
                      <span>{t('myWallet')}</span>
                    </Link>
                    {isSupplierOrAdmin && (
                      <Link
                        to={ROUTES.ADMIN_PRODUCTS}
                        className="header__dropdown-link"
                        onClick={() => setProfileMenuOpen(false)}
                      >
                        <Package size={14} className="header__dropdown-icon" />
                        <span>Products</span>
                      </Link>
                    )}
                    <div className="header__profile-divider" />
                    <button
                      onClick={() => {
                        clearUser();
                        setProfileMenuOpen(false);
                      }}
                      className="header__dropdown-logout"
                      type="button"
                    >
                      <LogOut size={14} className="header__dropdown-icon" />
                      <span>{t('signOut')}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to={ROUTES.LOGIN}
                className="header__action-btn header__profile-btn"
                aria-label={t('signIn')}
              >
                <User size={20} aria-hidden="true" />
              </Link>
            )}
          </div>

          {/* Mobile hamburger */}
          <button
            className="header__hamburger"
            onClick={toggleDrawer}
                aria-label={drawerOpen ? t('closeNavigation') : t('openNavigation')}
            aria-expanded={drawerOpen}
            aria-controls="mobile-drawer"
            type="button"
          >
            {drawerOpen
              ? <X size={22} aria-hidden="true" />
              : <Menu size={22} aria-hidden="true" />
            }
          </button>
        </div>
      </header>

      {/* Mobile drawer backdrop */}
        {drawerOpen && (
          <div
            className="header__backdrop"
            onClick={closeDrawer}
            aria-hidden="true"
          />
        )}

        {/* Mobile drawer (slides in from right) */}
        <nav
          id="mobile-drawer"
          className={`header__drawer ${drawerOpen ? 'header__drawer--open' : ''}`}
          aria-label="Mobile navigation"
          aria-hidden={!drawerOpen}
          inert={!drawerOpen || undefined}
        >
          <div className="header__drawer-header">
            <div className="header__drawer-brand">
              <span className="header__basket" aria-hidden="true" />
              <span className="header__logo-text">{profile.storeName || 'HariOm'}</span>
              <span className="header__logo-accent" aria-hidden="true" />
            </div>
            <button className="header__drawer-close" type="button" aria-label={t('closeNavigation')} onClick={closeDrawer}>
              <X size={20} aria-hidden="true" />
            </button>
            <label className="header__language-select">
              <span className="sr-only">{t('language')}</span>
              <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label={t('language')}>
                <option value="en">EN</option>
                <option value="mr">मराठी</option>
                <option value="hi">हिन्दी</option>
              </select>
            </label>
          </div>

          <div className="header__drawer-links">
            <NavLink to={ROUTES.HOME} className="header__drawer-link" onClick={closeDrawer}>
              {t('shop')}
            </NavLink>

            {isAuthenticated ? (
              <>
                <NavLink to={ROUTES.ORDERS} className="header__drawer-link" onClick={closeDrawer}>
                  {t('orders')}
                </NavLink>
                <NavLink to={ROUTES.NOTIFICATIONS} className="header__drawer-link" onClick={closeDrawer}>
                  {t('notifications')} {unreadCount > 0 && `(${unreadCount})`}
                </NavLink>
                <NavLink to={ROUTES.CART} className="header__drawer-link" onClick={closeDrawer}>
                  {t('cart')} ({itemCount})
                </NavLink>
                <NavLink to={ROUTES.PROFILE} className="header__drawer-link" onClick={closeDrawer}>
                  {t('profile')}
                </NavLink>
                <NavLink to={ROUTES.CUSTOMER_WALLET} className="header__drawer-link" onClick={closeDrawer}>
                  {t('myWallet')}
                </NavLink>
                {isSupplierOrAdmin && (
                  <NavLink to={ROUTES.ADMIN_PRODUCTS} className="header__drawer-link" onClick={closeDrawer}>
                    {t('products')}
                  </NavLink>
                )}
                <div className="header__drawer-divider" />
                <button 
                  className="header__drawer-logout" 
                  onClick={() => { clearUser(); closeDrawer(); }} 
                  type="button"
                >
                  <LogOut size={16} aria-hidden="true" />
                  <span>{t('signOut')}</span>
                </button>
              </>
            ) : (
              <>
                <div className="header__drawer-divider" />
                <NavLink to={ROUTES.LOGIN} className="header__drawer-link" onClick={closeDrawer}>
                  {t('signIn')}
                </NavLink>
                <NavLink to={ROUTES.REGISTER} className="header__drawer-link header__drawer-link--primary" onClick={closeDrawer}>
                  {t('createAccount')}
                </NavLink>
              </>
            )}
          </div>
        </nav>
    </>
  );
}
