import { useEffect, useState, useMemo } from 'react';
import { getRecommendations } from '../../../services/recommendationService.js';
import { getStoreCategories } from '../../../services/productService.js';
import { ProductCard } from '../ProductCard/index.jsx';
import { useTelemetry } from '../../../hooks/useTelemetry.js';
import { useCart } from '../../../hooks/useCart.js';
import { useAuth } from '../../../hooks/useAuth.js';
import { useToast } from '../../../hooks/useToast.js';
import { useLanguage } from '../../../context/useLanguage.js';
import { getItem } from '../../../utils/storage.js';
import { createCart, addCartItem } from '../../../services/cartService.js';
import { extractErrorMessage } from '../../../utils/extractErrorMessage.js';
import './index.css';

const ENGINE_TITLE_KEYS = {
  frequently_bought_together: 'frequentlyBoughtTogether',
  customers_also_viewed: 'customersAlsoViewed',
  similar_products: 'similarProducts',
  trending_products: 'trendingProducts',
  recently_viewed: 'recentlyViewed',
};

const RECOMMENDATION_LIST_KEYS = [
  'frequently_bought_together',
  'customers_also_viewed',
  'similar_products',
  'trending_products',
];

const normalizeRecommendations = (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  return Object.fromEntries(RECOMMENDATION_LIST_KEYS.map((key) => [
    key,
    Array.isArray(data[key])
      ? data[key].filter((product) => product && typeof product === 'object'
        && product.product_id != null
        && (typeof product.product_name === 'string' || typeof product.product_name_mr === 'string')
        && Number.isFinite(Number(product.selling_price)))
      : [],
  ]));
};

export function RecommendationRails({ productId }) {
  const { t } = useLanguage();
  const { trackEvent } = useTelemetry();
  const { isAuthenticated } = useAuth();
  const { cartId, setCartId, incrementCount } = useCart();
  const { showToast } = useToast();

  const [candidates, setCandidates] = useState(null);
  const [groceryCategoryIds, setGroceryCategoryIds] = useState(null);
  const [loading, setLoading] = useState(true);
  const [addingProductId, setAddingProductId] = useState(null);

  useEffect(() => {
    let isCurrent = true;
    getStoreCategories()
      .then((categories) => {
        if (!isCurrent) return;
        setGroceryCategoryIds(new Set(categories.map((category) => String(category.category_id))));
      })
      .catch(() => {
        if (isCurrent) setGroceryCategoryIds(new Set());
      });
    return () => { isCurrent = false; };
  }, []);

  // Fetch candidate rails from backend
  useEffect(() => {
    let active = true;
    setLoading(true);

    getRecommendations(productId)
      .then((data) => {
        if (active) {
          setCandidates(normalizeRecommendations(data));
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error('[RecommendationRails] Failed to load recommendations:', err);
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [productId]);

  // Handle Add to Cart from recommendation cards
  const handleAddToCart = async (product) => {
    if (!isAuthenticated) {
      showToast('info', 'Please log in to add items to your cart.');
      return;
    }

    setAddingProductId(product.product_id);
    try {
      let activeCartId = cartId;
      if (!activeCartId) {
        const newCart = await createCart();
        activeCartId = newCart.cart_id ?? newCart.id;
        setCartId(activeCartId);
      }
      await addCartItem({ cart_id: activeCartId, product_id: product.product_id, quantity: 1 });
      incrementCount(1);
      showToast('success', `${product.product_name} added to cart!`);

      trackEvent('add_to_cart', {
        productId: product.product_id,
        categoryId: product.category_id,
        metadata: { quantity: 1 }
      });
    } catch (err) {
      showToast('error', extractErrorMessage(err, 'Failed to add item to cart.'));
    } finally {
      setAddingProductId(null);
    }
  };

  // Dynamic rail generation with cross-rail deduplication
  const railsToRender = useMemo(() => {
    if (!candidates) return [];

    const {
      frequently_bought_together = [],
      customers_also_viewed = [],
      similar_products = [],
      trending_products = []
    } = candidates;

    // Read recently viewed from client storage
    const storedRecentlyViewed = getItem('recentlyViewed');
    const recentlyViewedRaw = Array.isArray(storedRecentlyViewed)
      ? storedRecentlyViewed.filter((item) => item && typeof item === 'object'
        && item.product_id != null
        && item.product_status === 'active'
        && item.category_id != null
        && groceryCategoryIds?.has(String(item.category_id)))
      : [];

    const resultRails = [];
    const excludeSet = new Set([parseInt(productId, 10)]);

    // ─── 1. Primary Recommendation Rail ───
    const [selectedEngine1, pool1] = frequently_bought_together.length >= 3
      ? ['frequently_bought_together', frequently_bought_together]
      : similar_products.length >= 4
        ? ['similar_products', similar_products]
        : ['trending_products', trending_products];

    // Filter deduplicated visible items for Rail 1
    const items1 = pool1.filter(p => !excludeSet.has(p.product_id));
    if (items1.length >= 2) {
      const selectedItems = items1.slice(0, 4);
      selectedItems.forEach(p => excludeSet.add(p.product_id));
      resultRails.push({
        source: selectedEngine1,
        title: t(ENGINE_TITLE_KEYS[selectedEngine1]),
        items: selectedItems
      });
    }

    // ─── 2. Secondary Recommendation Rail ───
    const [selectedEngine2, pool2] = customers_also_viewed.length >= 5
      ? ['customers_also_viewed', customers_also_viewed]
      : ['trending_products', trending_products];

    // Filter deduplicated visible items for Rail 2
    const items2 = pool2.filter(p => !excludeSet.has(p.product_id));
    if (items2.length >= 2) {
      const selectedItems = items2.slice(0, 4);
      selectedItems.forEach(p => excludeSet.add(p.product_id));
      resultRails.push({
        source: selectedEngine2,
        title: t(ENGINE_TITLE_KEYS[selectedEngine2]),
        items: selectedItems
      });
    }

    // ─── 3. Recently Viewed Rail (Optional) ───
    const items3 = recentlyViewedRaw.filter(p => !excludeSet.has(p.product_id));
    if (items3.length >= 2) {
      const selectedItems = items3.slice(0, 4);
      resultRails.push({
        source: 'recently_viewed',
        title: t(ENGINE_TITLE_KEYS.recently_viewed),
        items: selectedItems
      });
    }

    return resultRails;
  }, [candidates, productId, t, groceryCategoryIds]);

  if (loading) {
    return (
      <div className="recommendation-rails recommendation-rails--loading">
        {Array.from({ length: 2 }).map((_, rIdx) => (
          <div key={rIdx} className="recommendation-rails__section">
            <div className="recommendation-rails__shimmer-title" />
            <div className="recommendation-rails__grid">
              {Array.from({ length: 4 }).map((_, cIdx) => (
                <div key={cIdx} className="recommendation-rails__shimmer-card" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (railsToRender.length === 0) {
    return null;
  }

  return (
    <div className="recommendation-rails">
      {railsToRender.map((rail, rIdx) => (
        <section key={rIdx} className="recommendation-rails__section" aria-label={rail.title}>
          <h2 className="recommendation-rails__title">{rail.title}</h2>
          <div className="recommendation-rails__grid">
            {rail.items.map((prod) => (
              <ProductCard
                key={prod.product_id}
                product={prod}
                onAddToCart={() => handleAddToCart(prod)}
                isAdding={addingProductId === prod.product_id}
                onClick={() => {
                  trackEvent('recommendation_click', {
                    productId: prod.product_id,
                    metadata: {
                      source: rail.source,
                      product_id: prod.product_id
                    }
                  });
                }}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
