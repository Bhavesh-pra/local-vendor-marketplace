CREATE TABLE IF NOT EXISTS public.care_partners(
 user_id int PRIMARY KEY REFERENCES public.users(user_id), enabled boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS public.care_tasks(
 order_id int PRIMARY KEY REFERENCES public.orders(order_id) ON DELETE CASCADE,
 driver int REFERENCES public.users(user_id), version int NOT NULL DEFAULT 0,
 checked jsonb NOT NULL DEFAULT '[]', proposal jsonb, failed boolean NOT NULL DEFAULT false,
 pin text, expires timestamptz, attempts int NOT NULL DEFAULT 0, issued timestamptz,
 upi text, channel text, collected numeric(14,2) CHECK(collected>=0), settled_day date,
 feedback jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS care_upi ON public.care_tasks(lower(upi)) WHERE upi IS NOT NULL;
CREATE INDEX IF NOT EXISTS care_driver ON public.care_tasks(driver);
CREATE TABLE IF NOT EXISTS public.care_tickets(
 id serial PRIMARY KEY, order_id int NOT NULL REFERENCES public.orders(order_id) ON DELETE CASCADE,
 issue text NOT NULL, state text NOT NULL DEFAULT 'open', log jsonb NOT NULL DEFAULT '[]', ref text
);
CREATE UNIQUE INDEX IF NOT EXISTS care_refund_reference ON public.care_tickets(lower(ref)) WHERE ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS care_open_issue ON public.care_tickets(order_id,issue) WHERE state='open';
CREATE TABLE IF NOT EXISTS public.care_actions(
 id serial PRIMARY KEY,token uuid NOT NULL UNIQUE, actor int NOT NULL REFERENCES public.users(user_id),
 order_id int REFERENCES public.orders(order_id),kind text NOT NULL,detail jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS care_action_order ON public.care_actions(order_id,created_at);
CREATE TABLE IF NOT EXISTS public.care_settlements(
 driver int REFERENCES public.users(user_id), day date NOT NULL, received numeric(14,2) NOT NULL CHECK(received>=0),
 note text NOT NULL, PRIMARY KEY(driver,day)
);
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS owner_reply text;
DO $$ DECLARE n text; BEGIN
 FOREACH n IN ARRAY ARRAY['care_partners','care_tasks','care_tickets','care_actions','care_settlements'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',n);
 END LOOP;
END $$;
-- Existing clients must respect outstanding proposals and verified handover.
CREATE OR REPLACE FUNCTION public.care_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.care_tasks WHERE order_id=NEW.order_id AND
  ((proposal IS NOT NULL AND NEW.status NOT IN ('cancelled','returned')) OR
   (driver IS NOT NULL AND NEW.status IN ('out_for_delivery','completed') AND
   current_setting('hariom.handover',true) IS DISTINCT FROM NEW.order_id::text)))
 THEN RAISE EXCEPTION 'Delivery workflow required' USING ERRCODE='40001'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER care_order_status BEFORE UPDATE OF status ON public.orders FOR EACH ROW WHEN (NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION public.care_guard();
