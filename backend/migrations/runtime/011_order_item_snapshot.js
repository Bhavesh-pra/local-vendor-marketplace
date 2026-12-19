async function up(db) {
  await db.exec(`
    ALTER TABLE public.order_items ADD COLUMN product_snapshot JSONB;
    UPDATE public.order_items oi SET product_snapshot = jsonb_build_object(
      'product_name', p.product_name, 'product_name_mr', p.product_name_mr,
      'image_url', p.image_url, 'sku', v.sku, 'size', v.size, 'color', v.color
    )
    FROM public.product_variants v JOIN public.products p ON p.product_id = v.product_id
    WHERE oi.variant_id = v.variant_id;
    CREATE INDEX IF NOT EXISTS order_events_history_idx ON public.order_events(order_id, created_at, id);
  `);
}
module.exports = { id: '011_order_item_snapshot', up };
