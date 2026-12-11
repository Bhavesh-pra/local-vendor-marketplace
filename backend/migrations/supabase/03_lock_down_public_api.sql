-- The application uses its authenticated backend and direct PostgreSQL access.
-- No browser client should read or write the public schema through PostgREST.
-- This migration changes privileges only; it does not modify business rows.
BEGIN;

-- This row is used by the backend readiness check on PostgreSQL installs.
INSERT INTO public.schema_versions (version)
VALUES ('v1.0.0')
ON CONFLICT (version) DO NOTHING;

-- Remove any existing API grants and require RLS as a second protection layer.
DO $$
DECLARE
  relation RECORD;
  sequence RECORD;
  routine RECORD;
BEGIN
  FOR relation IN
    SELECT c.relname, c.relkind
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  LOOP
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated',
      relation.relname
    );

    IF relation.relkind IN ('r', 'p') THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation.relname);
    END IF;
  END LOOP;

  FOR sequence IN
    SELECT c.relname
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'S'
  LOOP
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM PUBLIC, anon, authenticated',
      sequence.relname
    );
  END LOOP;

  FOR routine IN
    SELECT p.oid, n.nspname, p.proname, p.prokind,
           pg_get_function_identity_arguments(p.oid) AS identity_arguments
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p')
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON %s %I.%I(%s) FROM PUBLIC, anon, authenticated',
      CASE WHEN routine.prokind = 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END,
      routine.nspname,
      routine.proname,
      routine.identity_arguments
    );
  END LOOP;
END
$$;

-- A public schema grant can otherwise be inherited through PUBLIC.
REVOKE ALL PRIVILEGES ON SCHEMA public FROM PUBLIC, anon, authenticated;

-- Keep future objects created by the migration/application owner closed too.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

-- Fail atomically if any public base table was missed.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class AS c
    JOIN pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS lockdown incomplete: a public table has RLS disabled';
  END IF;

  IF has_schema_privilege('anon', 'public', 'USAGE')
     OR has_schema_privilege('authenticated', 'public', 'USAGE') THEN
    RAISE EXCEPTION 'RLS lockdown incomplete: public schema remains accessible to API roles';
  END IF;
END
$$;

COMMIT;
