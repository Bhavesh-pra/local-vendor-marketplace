-- Additive. Only the server connection can read or change customer shopping lists.
CREATE TABLE IF NOT EXISTS public.customer_shopping (
  user_id integer PRIMARY KEY REFERENCES public.users(user_id) ON DELETE CASCADE,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  favorites jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(favorites) = 'array'),
  lists jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(lists) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.customer_shopping ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_shopping FROM PUBLIC, anon, authenticated;
