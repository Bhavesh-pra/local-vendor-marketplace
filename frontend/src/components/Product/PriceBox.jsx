import './PriceBox.css';

export default function PriceBox({ price, mrp, packLabel, unitPriceLabel }) {
  const sellingPrice = parseFloat(price || 0);
  const mrpVal = parseFloat(mrp || 0);

  const hasDiscount = mrpVal > sellingPrice;
  const discountPct = hasDiscount ? Math.round(((mrpVal - sellingPrice) / mrpVal) * 100) : 0;

  return (
    <div className="price-box-container">
      <div className="price-box-row">
        <span className="price-selling">₹{sellingPrice.toLocaleString('en-IN')}</span>
        {hasDiscount && (
          <>
            <span className="price-mrp">₹{mrpVal.toLocaleString('en-IN')}</span>
            <span className="price-discount">{discountPct}% OFF</span>
          </>
        )}
      </div>
      {(packLabel || unitPriceLabel) && (
        <p className="price-submeta">
          {packLabel}
          {packLabel && unitPriceLabel ? ' · ' : ''}
          {unitPriceLabel}
        </p>
      )}
    </div>
  );
}
