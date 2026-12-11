import { useMemo } from 'react';
import { ProductCard } from '../../../components/home/ProductCard/index.jsx';
import { useLanguage } from '../../../context/useLanguage.js';
import { getItem } from '../../../utils/storage.js';
import './CartRecommendations.css';

export function CartRecommendations({ products, cartItems, onAddToCart, isAddingProductId }) {
  const { t } = useLanguage();
  const recommended = useMemo(() => {
    const allProducts = Array.isArray(products) ? products : [];
    const cartProductIds = new Set(cartItems.map((item) => item.product_id));
    const storedRecentlyViewed = getItem('recentlyViewed');
    const localRecentlyViewed = Array.isArray(storedRecentlyViewed)
      ? storedRecentlyViewed.filter((item) => item && typeof item === 'object' && item.product_id != null)
      : [];

    const filteredRecent = localRecentlyViewed
      .map((rv) => allProducts.find((p) => p.product_id === rv.product_id))
      .filter((p) => p && p.product_status === 'active' && !cartProductIds.has(p.product_id));
    const activeCategories = new Set(cartItems.map((item) => item.category_id).filter(Boolean));
    if (activeCategories.size === 0) {
      filteredRecent.forEach((product) => {
        if (product.category_id) activeCategories.add(product.category_id);
      });
    }

    const sameCategory = allProducts.filter((product) =>
      product.product_status === 'active' && product.category_id && activeCategories.has(product.category_id) &&
      !cartProductIds.has(product.product_id) && !filteredRecent.some((recent) => recent.product_id === product.product_id)
    );
    const fallbacks = allProducts.filter((product) =>
      product.product_status === 'active' && !cartProductIds.has(product.product_id) &&
      !filteredRecent.some((recent) => recent.product_id === product.product_id) &&
      !sameCategory.some((same) => same.product_id === product.product_id)
    );
    return [...filteredRecent, ...sameCategory, ...fallbacks].slice(0, 4);
  }, [products, cartItems]);

  if (recommended.length === 0) return null;

  return (
    <div className="cart-recommendations">
      <h2 className="cart-recommendations__title">{t('recommendedGroceries')}</h2>
      <div className="cart-recommendations__grid">
        {recommended.map((product) => (
          <ProductCard
            key={product.product_id}
            product={product}
            onAddToCart={onAddToCart}
            isAdding={isAddingProductId === product.product_id}
          />
        ))}
      </div>
    </div>
  );
}
