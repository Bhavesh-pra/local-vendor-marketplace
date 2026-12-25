CREATE UNIQUE INDEX IF NOT EXISTS coupons_lower_code_unique ON public.coupons(lower(coupon_code));
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS promotion jsonb;
ALTER TABLE public.coupon_redemptions ADD COLUMN IF NOT EXISTS promoted_profit numeric(14,2);
ALTER TABLE public.coupon_redemptions ADD COLUMN IF NOT EXISTS promoted_net numeric(14,2);
CREATE TABLE IF NOT EXISTS public.stock_watches(
 user_id integer REFERENCES public.users(user_id) ON DELETE CASCADE,
 variant_id integer REFERENCES public.product_variants(variant_id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), notified_at timestamptz,
 PRIMARY KEY(user_id,variant_id)
);
ALTER TABLE public.stock_watches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.stock_watches FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.hariom_restock() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
 IF NEW.available_stock>0 AND (TG_OP='INSERT' OR OLD.available_stock<=0) THEN
   WITH ready AS (
    UPDATE public.stock_watches SET notified_at=now()
    WHERE variant_id=NEW.variant_id AND notified_at IS NULL RETURNING user_id,created_at
   )
   INSERT INTO public.notifications(user_id,type,title,message,event_key,metadata)
   SELECT r.user_id,'stock_alert','Back in stock · पुन्हा उपलब्ध · फिर उपलब्ध',
    p.product_name || ' ' || coalesce(v.size,''),'restock:'||r.user_id||':'||v.variant_id||':'||extract(epoch from r.created_at),
    jsonb_build_object('product_id',p.product_id,'variant_id',v.variant_id)::text
   FROM ready r JOIN public.product_variants v ON v.variant_id=NEW.variant_id
   JOIN public.products p ON p.product_id=v.product_id ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER hariom_stock_notification AFTER INSERT OR UPDATE OF available_stock ON public.inventory
 FOR EACH ROW EXECUTE FUNCTION public.hariom_restock();
