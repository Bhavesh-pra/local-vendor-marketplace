async function up(db) {
  await db.exec(`
    ALTER TABLE public.delivery_areas
      ADD COLUMN fixed_fee numeric(10,2) CHECK (fixed_fee >= 0),
      ADD COLUMN free_above numeric(10,2) CHECK (free_above >= 0);
    CREATE TABLE public.pickup_slots (
      pickup_time text PRIMARY KEY CHECK (pickup_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
      capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 1000),
      enabled boolean NOT NULL DEFAULT true
    );
    ALTER TABLE public.pickup_slots ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.pickup_slots FROM PUBLIC, anon, authenticated;
    INSERT INTO public.pickup_slots (pickup_time,capacity) VALUES ('10:00',10),('14:00',10),('18:00',10);
    ALTER TABLE public.orders
      ADD COLUMN pickup_time text REFERENCES public.pickup_slots,
      ADD COLUMN pickup_date text,
      ADD COLUMN pickup_history jsonb NOT NULL DEFAULT '[]'::jsonb;
    CREATE INDEX orders_pickup_idx ON public.orders(pickup_date,pickup_time) WHERE status <> 'cancelled';
  `);
}
module.exports = { id:'012_pickup_schedule', up };
