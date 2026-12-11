import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Search, Plus, Edit2, EyeOff, Eye, ClipboardList, Archive, Package, Copy } from 'lucide-react';
import { adminService } from '../../../../services/adminService.js';
import { ROUTES } from '../../../../constants/routes.js';
import { useToast } from '../../../../hooks/useToast.js';
import { useDocumentTitle } from '../../../../hooks/useDocumentTitle.js';
import { Spinner } from '../../../../components/ui/Spinner/index.jsx';
import { extractErrorMessage } from '../../../../utils/extractErrorMessage.js';
import './index.css';

export default function ProductList() {
  useDocumentTitle('Products — Admin');
  const { showToast } = useToast();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeMenuId, setActiveMenuId] = useState(null);

  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);
      const data = await adminService.getAllProducts();
      setProducts(data);
      setError(null);
    } catch (err) {
      const errMsg = extractErrorMessage(err, 'Failed to fetch products');
      setError(errMsg);
      showToast('error', errMsg);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Dropdown closing logic
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest('.products-dropdown-container')) {
        setActiveMenuId(null);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setActiveMenuId(null);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleToggleStatus = async (id, currentStatus) => {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    try {
      await adminService.setProductStatus(id, newStatus);
      showToast('success', `Product status set to ${newStatus}`);
      // update local state
      setProducts(prev =>
        prev.map(p => (p.product_id === id ? { ...p, product_status: newStatus } : p))
      );
    } catch (err) {
      const errMsg = extractErrorMessage(err, 'Failed to update product status');
      showToast('error', errMsg);
    }
  };

  const handleArchiveProduct = async (id) => {
    if (!window.confirm('Are you sure you want to archive this product? This will permanently remove it from active catalog views.')) {
      return;
    }
    try {
      await adminService.setProductStatus(id, 'archived');
      showToast('success', 'Product archived successfully');
      setProducts(prev => prev.filter(p => p.product_id !== id));
    } catch (err) {
      const errMsg = extractErrorMessage(err, 'Failed to archive product');
      showToast('error', errMsg);
    }
  };

  const handleDuplicateProduct = async (id) => {
    try {
      await adminService.duplicateProduct(id);
      showToast('success', 'Product duplicated successfully as Draft!');
      fetchProducts();
    } catch (err) {
      const errMsg = extractErrorMessage(err, 'Failed to duplicate product');
      showToast('error', errMsg);
    }
  };

  const filteredProducts = products.filter(p => {
    if (p.product_status === 'archived') return false;
    const search = searchQuery.trim().toLocaleLowerCase();
    const matchesSearch = !search || [p.product_name,p.product_name_mr,p.brand,p.sku]
      .some(value => String(value || '').toLocaleLowerCase().includes(search));
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && p.product_status === 'active') ||
      (statusFilter === 'inactive' && p.product_status === 'inactive') ||
      (statusFilter === 'draft' && p.product_status === 'draft');
    const matchesCategory = categoryFilter === 'all' || String(p.category_id) === categoryFilter;
    return matchesSearch && matchesStatus && matchesCategory;
  });
  const categories = [...new Map(products.filter(p => p.category_id && p.category_name)
    .map(p => [String(p.category_id), { id:String(p.category_id), name:p.category_name }])).values()]
    .sort((a,b) => a.name.localeCompare(b.name));
  const lowStockCount = products.filter(p => Number(p.stock)>0 && Number(p.reorder_level)>0 && Number(p.stock)<=Number(p.reorder_level)).length;
  const outOfStockCount = products.filter(p => Number(p.stock)<=0).length;
  const activeCount = products.filter(p => p.product_status==='active').length;

  return (
    <div className="product-list">
      <header className="ap-header">
        <div>
          <h1 className="ap-title">Products</h1>
          <p className="ap-subtitle">Manage catalog, pricing, stock and visibility</p>
        </div>
        <Link to={ROUTES.ADMIN_PRODUCTS_CREATE} className="ap-btn ap-btn--primary">
          <Plus size={16} />
          <span>Add Product</span>
        </Link>
      </header>

      <div className="product-list__summary" aria-label="Catalog summary" aria-busy={loading}>
        <article className="ap-card product-list__metric"><span>Active products</span><strong>{loading ? '—' : activeCount}</strong></article>
        <article className="ap-card product-list__metric"><span>Low stock</span><strong className={lowStockCount ? 'is-warning' : ''}>{loading ? '—' : lowStockCount}</strong></article>
        <article className="ap-card product-list__metric"><span>Out of stock</span><strong className={outOfStockCount ? 'is-error' : ''}>{loading ? '—' : outOfStockCount}</strong></article>
      </div>

      {error && (
        <div className="ap-card ap-empty" style={{ borderColor: 'var(--color-danger)' }}>
          <p style={{ color: 'var(--color-danger)' }}>{error}</p>
          <button className="ap-btn ap-btn--primary" onClick={fetchProducts} style={{ marginTop: '12px' }}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="ap-loading">
          <Spinner size="lg" />
        </div>
      ) : !error && (
        <div className="ap-card">
          <div className="product-list__toolbar">
            <div className="product-list__search">
              <Search className="product-list__search-icon" size={18} />
              <input
                type="text"
                placeholder="Search products…"
                aria-label="Search products by name"
                className="ap-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="product-list__filters">
              <select
                className="ap-select"
                value={statusFilter}
                aria-label="Filter products by status"
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="draft">Draft</option>
              </select>
              <select className="ap-select" value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)} aria-label="Filter by category">
                <option value="all">All categories</option>
                {categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
              <span className="product-list__count" aria-live="polite" aria-atomic="true">
                Showing {filteredProducts.length} of {products.length} products
              </span>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="ap-empty" style={{ padding: '60px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <Package size={40} style={{ color: 'var(--color-text-muted)', marginBottom: '16px' }} />
              <p className="ap-empty__title" style={{ fontSize: '18px', fontWeight: '700', color: 'var(--color-text-heading)' }}>No products available.</p>
              <p className="ap-empty__desc" style={{ color: 'var(--color-text-muted)', marginBottom: '20px' }}>Add Product.</p>
              <Link to={ROUTES.ADMIN_PRODUCTS_CREATE} className="ap-btn ap-btn--primary">
                <Plus size={16} />
                <span>Add Product</span>
              </Link>
            </div>
          ) : (
            <div className="ap-table-wrap">
              <table className="ap-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Category</th>
                    <th style={{ textAlign: 'center' }}>Variants</th>
                    <th>Price</th>
                    <th style={{ textAlign: 'center' }}>Total Stock</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProducts.map((p) => {
                    const stock = Number(p.stock || 0);
                    const isOut = stock <= 0;
                    const isLowStock = !isOut && Number(p.reorder_level || 0) > 0 && stock <= Number(p.reorder_level);
                    return (
                      <tr key={p.product_id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <img
                              src={p.image_url || '/placeholder-product.svg'}
                              alt={p.product_name}
                              className="product-list__thumb"
                              width="60"
                              height="60"
                              loading="lazy"
                              decoding="async"
                              onError={(e) => {
                                e.target.src = '/placeholder-product.svg';
                              }}
                            />
                            <div>
                              <div className="product-list__name">{p.product_name}</div>
                              {p.product_name_mr && <div className="product-list__name-mr" lang="mr" dir="auto">{p.product_name_mr}</div>}
                              {p.size_or_quantity && (
                                <span className="product-list__meta">{p.size_or_quantity}</span>
                              )}
                              {p.sku && <span className="product-list__sku">SKU {p.sku}</span>}
                            </div>
                          </div>
                        </td>
                        <td>{p.category_name || 'Others'}</td>
                        <td style={{ textAlign: 'center', fontWeight: '600' }}>
                          {p.variants_count || 1} variant(s)
                        </td>
                        <td className="product-list__price">{new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(p.selling_price)||0)}<small>per pack</small></td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontWeight: '700', fontSize: '14px', color: 'var(--color-text-heading)' }}>
                              {stock} packs
                            </span>
                            {isOut ? (
                              <span className="ap-badge ap-badge--red" style={{ fontSize: '10px', padding: '2px 8px' }}>Out of Stock</span>
                            ) : isLowStock ? (
                              <span className="ap-badge ap-badge--yellow" style={{ fontSize: '10px', padding: '2px 8px' }}>Low Stock</span>
                            ) : (
                              <span className="ap-badge ap-badge--green" style={{ fontSize: '10px', padding: '2px 8px' }}>Healthy</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`ap-badge ${
                              p.product_status === 'active' ? 'ap-badge--green' :
                              p.product_status === 'draft' ? 'ap-badge--yellow' : 'ap-badge--red'
                            }`}
                          >
                            {p.product_status.toUpperCase()}
                          </span>
                        </td>
                        <td>
                          <div className="ap-actions" style={{ justifyContent: 'flex-end' }}>
                            <Link
                              to={`/admin/products/${p.product_id}/edit`}
                              className="ap-btn ap-btn--ghost"
                              title="Edit Product"
                            >
                              <Edit2 size={14} />
                              <span>Edit</span>
                            </Link>
                            <Link
                              to={`${ROUTES.ADMIN_INVENTORY}?search=${encodeURIComponent(p.product_name)}`}
                              className="ap-btn ap-btn--ghost"
                              title="View Inventory Details"
                            >
                              <ClipboardList size={14} />
                              <span>Inventory</span>
                            </Link>
                            
                            <div className="products-dropdown-container" style={{ position: 'relative' }}>
                              <button
                                className="ap-btn ap-btn--ghost"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveMenuId(activeMenuId === p.product_id ? null : p.product_id);
                                }}
                                aria-label={`More actions for ${p.product_name}`}
                                aria-expanded={activeMenuId === p.product_id}
                                title="More Actions"
                                style={{ minWidth: '40px', justifyContent: 'center' }}
                              >
                                <span>⋮ More</span>
                              </button>
                              
                              {activeMenuId === p.product_id && (
                                <div className="products-dropdown-menu" id={`product-actions-${p.product_id}`}>
                                  <button
                                    className="dropdown-item"
                                    onClick={() => {
                                      handleToggleStatus(p.product_id, p.product_status);
                                      setActiveMenuId(null);
                                    }}
                                  >
                                    {p.product_status === 'active' ? (
                                      <>
                                        <EyeOff size={13} />
                                        <span>Hide</span>
                                      </>
                                    ) : (
                                      <>
                                        <Eye size={13} />
                                        <span>Show</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    className="dropdown-item"
                                    onClick={() => {
                                      handleDuplicateProduct(p.product_id);
                                      setActiveMenuId(null);
                                    }}
                                  >
                                    <Copy size={13} />
                                    <span>Duplicate</span>
                                  </button>
                                  <button
                                    className="dropdown-item text-danger"
                                    onClick={() => {
                                      handleArchiveProduct(p.product_id);
                                      setActiveMenuId(null);
                                    }}
                                  >
                                    <Archive size={13} />
                                    <span>Archive</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
