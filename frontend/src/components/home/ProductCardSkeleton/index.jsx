import { Skeleton } from '../../ui/Skeleton/index.jsx';
import './index.css';

export function ProductCardSkeleton() {
  return (
    <div className="product-card-skeleton" aria-hidden="true">
      <div className="product-card-skeleton__image">
        <Skeleton width="100%" height="100%" borderRadius="7px" />
      </div>
      <div className="product-card-skeleton__body">
        <Skeleton width="75%" height="16px" />
        <Skeleton width="52%" height="13px" />
        <Skeleton width="32px" height="13px" />
        <div className="product-card-skeleton__footer">
          <Skeleton width="55px" height="16px" />
          <Skeleton width="80px" height="40px" />
        </div>
      </div>
    </div>
  );
}
