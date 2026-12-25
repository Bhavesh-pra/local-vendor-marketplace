import { Ban, Banknote, Lock, RotateCcw, ShieldCheck, ShoppingBag, Star, Truck } from 'lucide-react';
import './TrustBadges.css';

export default function TrustBadges({ product }) {
  if (!product) return null;
  // Demo catalog items cannot be ordered; avoid showing checkout, return, or delivery promises.
  if (String(product.sku || '').startsWith('DEMO-GROCERY-')) return null;

  const { return_policy, trust_metrics, shipping } = product;

  // 1. Secure Payments
  const securePaymentsBadge = { Icon: Lock, title: 'Secure Checkout', desc: 'Encrypted payments' };

  // 2. Returns Trust (Dynamic from return policy)
  let returnsBadge = { Icon: RotateCcw, title: 'Easy Returns', desc: 'Return policy applies' };
  if (return_policy) {
    if (return_policy.type === 'non_returnable') {
      returnsBadge = { Icon: Ban, title: 'Non Returnable', desc: 'No returns allowed' };
    } else if (return_policy.type === 'replacement_only') {
      returnsBadge = { Icon: RotateCcw, title: `${return_policy.days} Day Replacement`, desc: 'Product replacement eligible' };
    } else if (return_policy.type === 'returnable') {
      returnsBadge = { Icon: RotateCcw, title: `${return_policy.days} Day Returns`, desc: 'Hassle-free returns' };
    }
  }

  // 3. Social Proof Trust (Dynamic from trust_metrics)
  let socialProofBadge = { Icon: ShieldCheck, title: 'Trusted Store', desc: 'Buy with confidence' };
  if (trust_metrics) {
    const { purchases_count, rating_average, verified_reviews_count } = trust_metrics;
    if (purchases_count > 0) {
      socialProofBadge = {
        Icon: ShoppingBag,
        title: `${purchases_count} Purchased`,
        desc: 'Real purchases completed'
      };
    } else if (verified_reviews_count > 0) {
      socialProofBadge = {
        Icon: Star,
        title: `${rating_average ? rating_average.toFixed(1) : '0'} Rating`,
        desc: `${verified_reviews_count} verified buyer reviews`
      };
    }
  }

  // 4. Shipping Trust (Dynamic from actual database capabilities)
  let shippingBadge = { Icon: Truck, title: 'Standard Delivery', desc: 'Secure packaging & shipping' };
  if (shipping) {
    if (shipping.free_shipping === 1) {
      shippingBadge = { Icon: Truck, title: 'Free Shipping', desc: 'Eligible for free shipping' };
    } else if (shipping.cod_available === 1) {
      shippingBadge = { Icon: Banknote, title: 'Cash On Delivery', desc: 'COD available at checkout' };
    }
  }

  const badges = [
    securePaymentsBadge,
    returnsBadge,
    socialProofBadge,
    shippingBadge
  ];

  return (
    <div className="trust-badges-container">
      {badges.map(({ Icon, title, desc }, idx) => (
        <div key={idx} className="trust-badge-card">
          <span className="trust-badge-icon" aria-hidden="true">
            <Icon size={18} strokeWidth={2} />
          </span>
          <div className="trust-badge-info">
            <span className="trust-badge-title">{title}</span>
            <span className="trust-badge-desc">{desc}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
