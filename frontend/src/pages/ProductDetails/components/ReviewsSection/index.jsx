import { useState, useMemo, useEffect, useRef } from 'react';
import { MessageSquare, ChevronLeft, ChevronRight, X, ThumbsUp, Check } from 'lucide-react';
import { resolveMediaUrl } from '../../../../lib/mediaUrl.js';
import { StarRating } from '../../../../components/ui/StarRating/index.jsx';
import { Skeleton } from '../../../../components/ui/Skeleton/index.jsx';
import { EmptyState } from '../../../../components/ui/EmptyState/index.jsx';
import { formatDate } from '../../../../utils/formatters.js';
import { voteHelpful } from '../../../../services/reviewService.js';
import { useToast } from '../../../../hooks/useToast.js';
import { useAuth } from '../../../../hooks/useAuth.js';
import { useLanguage } from '../../../../context/useLanguage.js';
import './index.css';

const SORT_OPTIONS = [
  { value: 'newest', label: 'newestReview' },
  { value: 'oldest', label: 'oldestReview' },
  { value: 'highest', label: 'highestRated' },
  { value: 'lowest', label: 'lowestRated' },
  { value: 'helpful', label: 'mostHelpful' },
];

/**
 * ReviewItem — individual review card with expandable comment, helpful button, and verified badge.
 */
function ReviewItem({ review }) {
  const { language, t } = useLanguage();
  const storeReplyLabel = { mr: 'दुकानाचे उत्तर', hi: 'दुकान का जवाब', en: 'Store response' }[language] || 'Store response';
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const [isExpanded, setIsExpanded] = useState(false);
  const [helpfulCount, setHelpfulCount] = useState(
    Number.isFinite(Number(review.helpful_count)) ? Number(review.helpful_count) : 0
  );
  const [markedHelpful, setMarkedHelpful] = useState(!!review.user_marked_helpful);
  const [isVoting, setIsVoting] = useState(false);
  const votingRef = useRef(false);
  const [activeImageIdx, setActiveImageIdx] = useState(null);
  const imageTriggerRef = useRef(null);
  const lightboxCloseRef = useRef(null);

  const closeImageViewer = () => {
    setActiveImageIdx(null);
    requestAnimationFrame(() => imageTriggerRef.current?.focus());
  };

  useEffect(() => {
    if (activeImageIdx === null) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeImageViewer();
      } else if (event.key === 'ArrowLeft' && review.images.length > 1) {
        event.preventDefault();
        setActiveImageIdx((index) => index > 0 ? index - 1 : review.images.length - 1);
      } else if (event.key === 'ArrowRight' && review.images.length > 1) {
        event.preventDefault();
        setActiveImageIdx((index) => index < review.images.length - 1 ? index + 1 : 0);
      } else if (event.key === 'Tab') {
        const dialog = document.querySelector('.reviews-lightbox');
        const focusable = Array.from(dialog?.querySelectorAll('button:not([disabled])') || []);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [activeImageIdx, review.images.length]);

  const isLongText = review.comment && review.comment.length > 180;
  const displayComment = isLongText && !isExpanded
    ? `${review.comment.slice(0, 180)}...`
    : review.comment;

  const handleHelpful = async () => {
    if (votingRef.current) return;
    if (!isAuthenticated) {
      showToast('info', 'Please log in to vote reviews as helpful.');
      return;
    }
    votingRef.current = true;
    setIsVoting(true);
    try {
      const data = await voteHelpful(review.review_id);
      const nextHelpfulCount = Number(data?.helpful_count);
      if (!Number.isFinite(nextHelpfulCount) || typeof data?.user_marked_helpful !== 'boolean') {
        throw new Error('The helpful-vote response was incomplete.');
      }
      setHelpfulCount(nextHelpfulCount);
      setMarkedHelpful(data.user_marked_helpful);
    } catch {
      showToast('error', 'Failed to update helpful vote');
    } finally {
      votingRef.current = false;
      setIsVoting(false);
    }
  };

  const handlePrevImage = (e) => {
    e.stopPropagation();
    setActiveImageIdx((prev) => (prev > 0 ? prev - 1 : review.images.length - 1));
  };

  const handleNextImage = (e) => {
    e.stopPropagation();
    setActiveImageIdx((prev) => (prev < review.images.length - 1 ? prev + 1 : 0));
  };

  return (
    <article className="reviews-section__item">
      <header className="reviews-section__item-header">
        <div className="reviews-section__user-info-row">
          <span className="reviews-section__username">{review.username}</span>
          <StarRating value={review.rating} />
          <span className="reviews-section__date">{formatDate(review.created_at)}</span>
        </div>
        {review.verified_purchase && (
          <span className="reviews-section__verified-badge">
            <Check size={12} strokeWidth={2.5} aria-hidden="true" />
            <span>{t('verifiedPurchase')}</span>
          </span>
        )}
      </header>

      {review.title && (
        <h4 className="reviews-section__item-title">{review.title}</h4>
      )}

      <p className="reviews-section__comment">
        {displayComment}
        {isLongText && (
          <button
            type="button"
            className="reviews-section__comment-expand-btn"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? ` ${t('showLess')}` : ` ${t('readMore')}`}
          </button>
        )}
      </p>

      {/* Review Images thumbnail gallery */}
      {review.images && review.images.length > 0 && (
        <div className="reviews-section__media-gallery">
          {review.images.map((img, idx) => (
            <button
              key={img.image_id}
              type="button"
              className="reviews-section__media-thumb"
              aria-label={t('viewReviewImage').replace('{count}', String(idx + 1))}
              onClick={(event) => {
                imageTriggerRef.current = event.currentTarget;
                setActiveImageIdx(idx);
                requestAnimationFrame(() => lightboxCloseRef.current?.focus());
              }}
            >
              <img src={resolveMediaUrl(img.image_url, import.meta.env.VITE_API_BASE_URL)} alt="" width="120" height="120" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {review.owner_reply && (
        <div className="reviews-section__owner-reply">
          <span className="reviews-section__owner-reply-label">{storeReplyLabel}</span>
          <p className="reviews-section__owner-reply-text">{review.owner_reply}</p>
        </div>
      )}

      <div className="reviews-section__item-footer">
        <button
          type="button"
          className={`reviews-section__helpful-btn ${markedHelpful ? 'reviews-section__helpful-btn--active' : ''}`}
          onClick={handleHelpful}
          aria-pressed={markedHelpful}
          aria-busy={isVoting}
          disabled={isVoting}
        >
          <ThumbsUp size={14} strokeWidth={2} aria-hidden="true" />
          <span>{t('helpful')}</span>
          {helpfulCount > 0 && <span className="helpful-count">({helpfulCount})</span>}
        </button>
      </div>

      {/* Media Lightbox overlay dialog */}
      {activeImageIdx !== null && (
        <div className="reviews-lightbox" role="dialog" aria-modal="true" aria-label={t('reviewImageViewer')} onClick={(event) => { if (event.target === event.currentTarget) closeImageViewer(); }}>
          <button ref={lightboxCloseRef} type="button" className="reviews-lightbox__close" aria-label={t('closeReviewImage')} onClick={closeImageViewer}>
            <X size={24} />
          </button>
          {review.images.length > 1 && (
            <>
              <button type="button" className="reviews-lightbox__nav reviews-lightbox__nav--prev" aria-label={t('previousImage')} onClick={handlePrevImage}>
                <ChevronLeft size={28} />
              </button>
              <button type="button" className="reviews-lightbox__nav reviews-lightbox__nav--next" aria-label={t('nextImage')} onClick={handleNextImage}>
                <ChevronRight size={28} />
              </button>
            </>
          )}
          <div className="reviews-lightbox__content" onClick={(e) => e.stopPropagation()}>
            <img src={resolveMediaUrl(review.images[activeImageIdx].image_url, import.meta.env.VITE_API_BASE_URL)} alt="Enlarged review media" width="800" height="600" />
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * ReviewsSection — sortable list of product reviews.
 */
export function ReviewsSection({
  reviews,
  loading,
  error = '',
  onRetry,
  visibleCount = 3,
  hasNext = false,
  totalCount = 0,
  onLoadMore,
  onShowLess
}) {
  const { t } = useLanguage();
  const [sortBy, setSortBy] = useState('newest');

  const sortedReviews = useMemo(() => {
    const arr = [...reviews];
    switch (sortBy) {
      case 'oldest':
        return arr.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      case 'highest':
        return arr.sort((a, b) => b.rating - a.rating);
      case 'lowest':
        return arr.sort((a, b) => a.rating - b.rating);
      case 'helpful':
        return arr.sort((a, b) => (b.helpful_count || 0) - (a.helpful_count || 0));
      case 'newest':
      default:
        return arr.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
  }, [reviews, sortBy]);

  const visibleReviews = useMemo(() => {
    return sortedReviews.slice(0, visibleCount);
  }, [sortedReviews, visibleCount]);

  if (loading) {
    return (
      <div className="reviews-section">
        <h2 className="reviews-section__title">{t('reviews')}</h2>
        <div className="reviews-section__list">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className="reviews-section__item-skeleton">
              <div className="reviews-section__item-header-skeleton">
                <Skeleton width="120px" height="18px" borderRadius="var(--radius-sm)" />
                <Skeleton width="80px" height="14px" borderRadius="var(--radius-sm)" />
              </div>
              <Skeleton width="100px" height="14px" borderRadius="var(--radius-sm)" style={{ marginBlock: 'var(--space-2)' }} />
              <Skeleton width="100%" height="32px" borderRadius="var(--radius-sm)" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="reviews-section">
      <div className="reviews-section__header-row">
        <h2 className="reviews-section__title">
          {t('reviews')} {totalCount > 0 && `(${totalCount})`}
        </h2>

        {reviews.length > 1 && (
          <div className="reviews-section__sort-wrap">
            <label htmlFor="reviews-sort" className="reviews-section__sort-label">{t('sortReviews')}</label>
            <select
              id="reviews-sort"
              className="reviews-section__sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              {SORT_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{t(opt.label)}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {error ? (
        <div className="reviews-section__error" role="alert">
          <p>{error}</p>
          {onRetry && (
            <button type="button" className="reviews-section__load-btn" onClick={onRetry}>
              {t('tryAgain')}
            </button>
          )}
        </div>
      ) : sortedReviews.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          heading={t('noReviews')}
          body={t('firstReview')}
        />
      ) : (
        <div className="reviews-section__list">
          {visibleReviews.map((review) => (
            <ReviewItem key={review.review_id} review={review} />
          ))}

          <div className="reviews-section__pagination">
            <p className="reviews-section__pagination-info">
              {t('showingReviews').replace('{visible}', Math.min(visibleCount, totalCount)).replace('{total}', totalCount)}
            </p>
            {hasNext ? (
              <button
                type="button"
                className="reviews-section__load-btn"
                onClick={onLoadMore}
              >
                {t('loadMoreReviews')}
              </button>
            ) : totalCount > 3 ? (
              <button
                type="button"
                className="reviews-section__load-btn"
                onClick={onShowLess}
              >
                {t('showLess')}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
