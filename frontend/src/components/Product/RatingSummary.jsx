import { Star } from 'lucide-react';
import { useLanguage } from '../../context/useLanguage.js';
import './RatingSummary.css';

export default function RatingSummary({ rating = 0, reviewsCount = 0 }) {
  const { t } = useLanguage();
  const numericRating = Number(rating || 0);
  const numericCount = Number(reviewsCount || 0);
  const roundedRating = numericRating.toFixed(1);
  const stars = Math.round(numericRating);

  if (numericRating === 0 || numericCount === 0) {
    return (
      <div className="rating-summary-container rating-summary-container--empty">
        <Star size={14} strokeWidth={1.75} className="rating-star-empty-icon" aria-hidden="true" />
        <span className="rating-no-ratings">{t('noRatings')}</span>
      </div>
    );
  }

  return (
    <a href="#product-reviews" className="rating-summary-link">
      <div className="rating-stars" aria-label={`Rating: ${roundedRating} out of 5 stars`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            size={14}
            strokeWidth={1.5}
            fill={star <= stars ? '#E9A23B' : 'none'}
            color={star <= stars ? '#E9A23B' : '#CBD5CC'}
            className="rating-star"
            aria-hidden="true"
          />
        ))}
      </div>
      <span className="rating-number">{roundedRating}</span>
      <span className="rating-count-sep" aria-hidden="true">·</span>
      <span className="rating-reviews-count">
        {numericCount} Review{numericCount > 1 ? 's' : ''}
      </span>
    </a>
  );
}
