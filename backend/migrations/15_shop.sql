CREATE TABLE IF NOT EXISTS public.shop_records(
 id serial PRIMARY KEY, token uuid NOT NULL UNIQUE, actor integer NOT NULL REFERENCES public.users(user_id),
 kind text NOT NULL, business_day date NOT NULL, amount numeric(16,2) NOT NULL CHECK(amount>=0),
 supplier integer REFERENCES public.suppliers(supplier_id), ref text, payload jsonb NOT NULL,
 fingerprint text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_invoice ON public.shop_records(supplier,lower(ref)) WHERE kind='purchase';
CREATE UNIQUE INDEX IF NOT EXISTS shop_upi ON public.shop_records(lower(ref)) WHERE kind='sale' AND ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS shop_days ON public.shop_records(business_day,kind);
CREATE TABLE IF NOT EXISTS public.shop_lots(
 id serial PRIMARY KEY, variant_id integer NOT NULL REFERENCES public.product_variants(variant_id),
 receipt integer NOT NULL REFERENCES public.shop_records(id), batch text NOT NULL, expiry date NOT NULL,
 quantity integer NOT NULL CHECK(quantity>=0), cost numeric(14,2) NOT NULL CHECK(cost>0)
);
CREATE INDEX IF NOT EXISTS shop_lot_pack ON public.shop_lots(variant_id,expiry) WHERE quantity>0;
CREATE TABLE IF NOT EXISTS public.shop_order_cost(
 item integer PRIMARY KEY REFERENCES public.order_items(order_item_id) ON DELETE CASCADE, cost numeric(14,2)
);
ALTER TABLE public.shop_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_order_cost ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_records,public.shop_lots,public.shop_order_cost FROM PUBLIC,anon,authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS store_pack_barcode ON public.product_variants(barcode) WHERE barcode IS NOT NULL AND barcode<>'';
CREATE OR REPLACE FUNCTION public.shop_capture_cost() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO public.shop_order_cost(item,cost)
 SELECT NEW.order_item_id,nullif(coalesce(v.cost_override,p.cost_price),0)
 FROM public.product_variants v JOIN public.products p USING(product_id) WHERE v.variant_id=NEW.variant_id;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER shop_cost_at_order AFTER INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.shop_capture_cost();
-- All inventory reductions share the same lot ledger. Unbatched opening stock is used last.
CREATE OR REPLACE FUNCTION public.shop_reduce_lots() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE
 n int:=OLD.available_stock-NEW.available_stock;
 lot record;
 used int;
 target text:=nullif(current_setting('hariom.loss_lot',true),'');
BEGIN
 IF n<=0 THEN RETURN NEW; END IF;
 IF NEW.available_stock<0 THEN RAISE EXCEPTION 'Negative inventory'; END IF;
 IF target IS NOT NULL AND target::int>0 THEN
   UPDATE public.shop_lots SET quantity=quantity-n WHERE id=target::int AND variant_id=NEW.variant_id AND quantity>=n;
   IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient batch'; END IF;
 ELSIF target IS NULL THEN
   FOR lot IN SELECT id,quantity FROM public.shop_lots WHERE variant_id=NEW.variant_id AND quantity>0
       AND expiry>=(now() AT TIME ZONE 'Asia/Kolkata')::date ORDER BY expiry,id FOR UPDATE LOOP
     used:=least(n,lot.quantity);
     UPDATE public.shop_lots SET quantity=quantity-used WHERE id=lot.id;
     n:=n-used;
     EXIT WHEN n=0;
   END LOOP;
 END IF;
 IF (SELECT coalesce(sum(quantity),0) FROM public.shop_lots WHERE variant_id=NEW.variant_id)>NEW.available_stock
 THEN RAISE EXCEPTION 'Insufficient saleable stock'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER shop_inventory_lots BEFORE UPDATE OF available_stock ON public.inventory
 FOR EACH ROW WHEN (NEW.available_stock<OLD.available_stock) EXECUTE FUNCTION public.shop_reduce_lots();
