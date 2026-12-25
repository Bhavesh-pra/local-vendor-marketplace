CREATE TABLE IF NOT EXISTS public.club_settings(
 id int PRIMARY KEY CHECK(id=1), version int NOT NULL DEFAULT 1, config jsonb NOT NULL
);
INSERT INTO public.club_settings VALUES(1,1,'{"enabled":false,"rate":1,"min":200,"cap":50,"percent":10,"margin":5,"expiry":180,"birthday":0,"referral":0,"festival":0,"date":""}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.club_members(
 user_id int PRIMARY KEY REFERENCES public.users(user_id) ON DELETE CASCADE,
 member text NOT NULL UNIQUE,invite text NOT NULL UNIQUE,
 referred int REFERENCES public.users(user_id) ON DELETE SET NULL CHECK(referred<>user_id),
 birthday text, preferences jsonb NOT NULL DEFAULT '{}', plans jsonb NOT NULL DEFAULT '{}',
 recent jsonb NOT NULL DEFAULT '[]', seen jsonb NOT NULL DEFAULT '{}'
);
ALTER TABLE public.coupons ADD COLUMN IF NOT EXISTS club_owner integer REFERENCES public.users(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS club_single_code ON public.coupons(club_owner) WHERE club_owner IS NOT NULL AND status='active';
CREATE TABLE IF NOT EXISTS public.club_events(
 source text PRIMARY KEY,user_id int NOT NULL REFERENCES public.users(user_id),
 order_id int UNIQUE REFERENCES public.orders(order_id) ON DELETE CASCADE,
 bill int UNIQUE REFERENCES public.shop_records(id),day date NOT NULL,
 earn integer NOT NULL DEFAULT 0, spend integer NOT NULL DEFAULT 0,
 expiry date NOT NULL, referrer int REFERENCES public.users(user_id),bonus int DEFAULT 0,
 created_at timestamptz DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS club_customer ON public.club_events(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS club_one_referral ON public.club_events(user_id) WHERE referrer IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.club_alerts(
 user_id int REFERENCES public.users(user_id) ON DELETE CASCADE,
 key text NOT NULL,title text NOT NULL,body text NOT NULL,category text NOT NULL,
 created_at timestamptz DEFAULT now(), seen boolean NOT NULL DEFAULT false, PRIMARY KEY(user_id,key)
);
DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['club_settings','club_members','club_events','club_alerts'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',n);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.club_order() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog, public AS $$
DECLARE
 cfg jsonb; u int; source_id text; oid int; bid int; amt numeric; earned int:=0; spent int:=0;
 d date:=(now() AT TIME ZONE 'Asia/Kolkata')::date; m public.club_members%ROWTYPE;
 ref int; bonus int:=0; code public.coupons%ROWTYPE;
BEGIN
 IF TG_TABLE_NAME='orders' THEN
  u:=NEW.user_id;oid:=NEW.order_id;source_id:='WEB-'||oid;
  amt:=greatest(0,NEW.subtotal_amount-coalesce(NEW.discount_amount,0));
  IF NEW.coupon_id IS NOT NULL THEN
   SELECT * INTO code FROM public.coupons WHERE coupon_id=NEW.coupon_id AND club_owner IS NOT NULL FOR UPDATE;
   IF FOUND THEN
    IF u IS DISTINCT FROM code.club_owner OR code.status<>'active' OR code.expiration_date<>d::text OR NEW.discount_amount IS DISTINCT FROM code.discount_value THEN RAISE EXCEPTION 'Invalid member reward'; END IF;
    spent:=code.discount_value;
    UPDATE public.coupons SET status='inactive' WHERE coupon_id=code.coupon_id;
   END IF;
  END IF;
 ELSE
  IF NEW.kind<>'sale' OR NEW.payload->>'memberId' IS NULL THEN RETURN NEW; END IF;
  u:=(NEW.payload->>'memberId')::int;bid:=NEW.id;source_id:='POS-'||bid;amt:=NEW.amount;
 END IF;
 IF u IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO m FROM public.club_members WHERE user_id=u FOR UPDATE;
 IF NOT FOUND THEN IF spent>0 THEN RAISE EXCEPTION 'Unknown member'; END IF; RETURN NEW; END IF;
 SELECT config INTO cfg FROM public.club_settings WHERE id=1;
 IF (cfg->>'enabled')::boolean AND amt>0 AND amt>=(cfg->>'min')::numeric THEN
  earned:=floor(amt*(cfg->>'rate')::numeric/100);
  IF NOT EXISTS(SELECT 1 FROM public.club_events WHERE user_id=u AND day=d AND earn>0) THEN
   IF m.birthday=to_char(d,'MM-DD') THEN earned:=earned+(cfg->>'birthday')::int; END IF;
   IF cfg->>'date'=d::text THEN earned:=earned+(cfg->>'festival')::int; END IF;
  END IF;
  IF m.referred IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.club_events WHERE user_id=u AND referrer IS NOT NULL) THEN
   ref:=m.referred;bonus:=(cfg->>'referral')::int;
  END IF;
 END IF;
 INSERT INTO public.club_events(source,user_id,order_id,bill,day,earn,spend,expiry,referrer,bonus)
 VALUES(source_id,u,oid,bid,d,earned,spent,d+(cfg->>'expiry')::int,ref,bonus);
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER club_web AFTER INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.club_order();
CREATE OR REPLACE TRIGGER club_counter AFTER INSERT ON public.shop_records FOR EACH ROW WHEN (NEW.kind='sale') EXECUTE FUNCTION public.club_order();
