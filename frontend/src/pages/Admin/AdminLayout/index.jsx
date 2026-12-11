import { useState, useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ClipboardList,
  ShoppingBag,
  Users,
  LogOut,
  Store,
  Menu,
  Settings,
  RefreshCw,
  Tag,
  FileText,
  TrendingUp,
  UserCheck,
  Activity,
  Landmark,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth.js';
import { useToast } from '../../../hooks/useToast.js';
import { ROUTES } from '../../../constants/routes.js';
import './index.css';

/** Nav grouped by business function — easier to scan than 14 flat items */
const NAV_GROUPS = [
  {
    group: null,
    items: [
      { label: 'Dashboard', icon: LayoutDashboard, path: ROUTES.ADMIN, end: true },
    ],
  },
  {
    group: 'Commerce',
    items: [
      { label: 'Orders',    icon: ShoppingBag,  path: ROUTES.ADMIN_ORDERS    },
      { label: 'Returns',   icon: RefreshCw,    path: ROUTES.ADMIN_RETURNS   },
      { label: 'Customers', icon: Users,         path: ROUTES.ADMIN_CUSTOMERS },
      { label: 'Udhari Ledger', icon: Landmark, path: ROUTES.ADMIN_UDHARI },
      { label: 'Coupons',   icon: Tag,           path: ROUTES.ADMIN_COUPONS  },
    ],
  },
  {
    group: 'Catalog',
    items: [
      { label: 'Products',        icon: Package,       path: ROUTES.ADMIN_PRODUCTS        },
      { label: 'Inventory',       icon: ClipboardList, path: ROUTES.ADMIN_INVENTORY       },
      { label: 'Purchase Orders', icon: FileText,      path: ROUTES.ADMIN_PURCHASE_ORDERS },
    ],
  },
  {
    group: 'Finance & Analytics',
    items: [
      { label: 'Finance Center',     icon: Landmark,   path: ROUTES.ADMIN_FINANCE              },
      { label: 'Analytics',          icon: TrendingUp, path: ROUTES.ADMIN_ANALYTICS            },
      { label: 'Supplier Perf.',     icon: UserCheck,  path: ROUTES.ADMIN_SUPPLIER_PERFORMANCE },
      { label: 'Inventory Forecast', icon: TrendingUp, path: ROUTES.ADMIN_INVENTORY_FORECAST   },
      { label: 'Ops Metrics',        icon: Activity,   path: ROUTES.ADMIN_OPERATIONS_METRICS   },
    ],
  },
  {
    group: 'System',
    items: [
      { label: 'Settings', icon: Settings, path: ROUTES.ADMIN_SETTINGS },
      { label: 'Delivery Setup', icon: Truck, path: ROUTES.ADMIN_DELIVERY },
    ],
  },
];

/**
 * AdminLayout — the persistent shell for all /admin/* pages.
 * Renders: sidebar (brand + grouped nav + logout) + header + <Outlet />.
 * Fetches pending request count for the notification badge.
 */
export default function AdminLayout() {
  const { user, clearUser } = useAuth();
  const { showToast }       = useToast();
  const navigate             = useNavigate();
  const [sidebarOpen, setSidebarOpen]   = useState(false);
  const menuButtonRef = useRef(null);
  const sidebarRef = useRef(null);
  const previousSidebarOpenRef = useRef(false);

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 993px)');
    const handleBreakpointChange = (event) => {
      if (event.matches) setSidebarOpen(false);
    };
    desktopQuery.addEventListener('change', handleBreakpointChange);
    return () => desktopQuery.removeEventListener('change', handleBreakpointChange);
  }, []);

  useEffect(() => {
    let focusTimer;
    if (sidebarOpen) {
      focusTimer = window.setTimeout(() => sidebarRef.current?.querySelector('.al-nav a')?.focus(), 0);
    } else if (previousSidebarOpenRef.current) {
      focusTimer = window.setTimeout(() => {
        const trigger = menuButtonRef.current;
        if (trigger && getComputedStyle(trigger).display !== 'none') trigger.focus();
        else sidebarRef.current?.querySelector('.al-nav a[aria-current="page"]')?.focus();
      }, 0);
    }
    previousSidebarOpenRef.current = sidebarOpen;
    if (!sidebarOpen) return () => window.clearTimeout(focusTimer);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSidebarOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(sidebarRef.current?.querySelectorAll(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      ) || []).filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!sidebarRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [sidebarOpen]);

  const handleLogout = () => {
    clearUser();
    showToast('success', 'Signed out successfully');
    navigate(ROUTES.LOGIN, { replace: true });
  };

  const role = user?.role || 'admin';

  // Build visible groups, remapping supplier paths where needed and stripping non-supplier items
  const visibleGroups = NAV_GROUPS.map(group => ({
    ...group,
    items: group.items.map(item => {
      if (item.path === ROUTES.ADMIN_PURCHASE_ORDERS && role === 'supplier') {
        return { ...item, path: ROUTES.SUPPLIER_PURCHASE_ORDERS };
      }
      if (item.path === ROUTES.ADMIN_ANALYTICS && role === 'supplier') {
        return { ...item, path: ROUTES.SUPPLIER_ANALYTICS };
      }
      return item;
    }).filter(item => {
      if (role === 'supplier') {
        return item.path === ROUTES.ADMIN_PRODUCTS ||
               item.path === ROUTES.SUPPLIER_PURCHASE_ORDERS ||
               item.path === ROUTES.SUPPLIER_ANALYTICS;
      }
      return true;
    }),
  })).filter(group => group.items.length > 0);

  return (
    <div className="al-root">
      <a href="#admin-main-content" className="al-skip-link">Skip to main content</a>
      {/* ── Mobile overlay ── */}
      {sidebarOpen && (
        <div
          className="al-overlay"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Sidebar ── */}
      <aside
        id="admin-navigation-sidebar"
        ref={sidebarRef}
        className={`al-sidebar ${sidebarOpen ? 'al-sidebar--open' : ''}`}
      >
        {/* Brand */}
        <Link to="/" className="al-brand" aria-label="Return to HariOm Kirana shop">
          <div className="al-brand__icon">
            <Store size={18} />
          </div>
          <div className="al-brand__text">
            <span className="al-brand__name">HariOm Kirana</span>
            <span className="al-brand__role">Store operations</span>
          </div>
        </Link>

        {/* Grouped Navigation */}
        <nav className="al-nav" aria-label="Admin navigation">
          {visibleGroups.map((group, gi) => (
            <div key={gi} className="al-nav__group">
              {group.group && (
                <div className="al-nav__group-label">{group.group}</div>
              )}
              {group.items.map(({ label, icon: Icon, path, end }) => (
                <NavLink
                  key={path}
                  to={path}
                  end={end}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `al-nav__item${isActive ? ' al-nav__item--active' : ''}`
                  }
                >
                  <Icon size={17} className="al-nav__icon" />
                  <span className="al-nav__label">{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        {/* Logout */}
        <div className="al-sidebar__footer">
          <button
            className="al-logout-btn"
            onClick={handleLogout}
            type="button"
            id="admin-logout-btn"
            aria-label="Logout"
          >
            <LogOut size={17} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* ── Main area ── */}
      <div className="al-main">
        {/* Top Header */}
        <header className="al-header">
          <button
            ref={menuButtonRef}
            className="al-header__menu-btn"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={sidebarOpen}
            aria-controls="admin-navigation-sidebar"
            type="button"
          >
            <Menu size={22} />
          </button>
          <div className="al-header__right">
            <Link to="/" className="al-shop-link"><Store size={16}/><span>Open shop</span></Link>
            <div className="al-header__user">
              <div className="al-header__avatar" aria-hidden="true">
                {user?.username?.charAt(0)?.toUpperCase() ?? 'A'}
              </div>
              <div className="al-header__user-info">
                <span className="al-header__username">{user?.username}</span>
                <span className="al-header__role">{user?.role}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main id="admin-main-content" className="al-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
