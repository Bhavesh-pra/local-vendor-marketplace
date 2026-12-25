// Customer-facing reads use the same expiry boundary as shop_reduce_lots.
module.exports = database => database.isPostgres ? `(
  SELECT stock.variant_id, stock.reorder_level, stock.last_restock_date,
    greatest(0, stock.available_stock - coalesce(expired.units, 0))::integer AS available_stock
  FROM inventory stock
  LEFT JOIN (
    SELECT variant_id, sum(quantity) AS units
    FROM shop_lots
    WHERE quantity > 0 AND expiry < (now() AT TIME ZONE 'Asia/Kolkata')::date
    GROUP BY variant_id
  ) expired ON expired.variant_id = stock.variant_id
)` : 'inventory';
