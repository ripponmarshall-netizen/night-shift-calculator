-- Save online: the one table behind the optional sign-in (see README,
-- "Save online"). Neon project "Night Shift Calculator", branch production,
-- database neondb. Already applied there; kept here to rebuild it (a new
-- branch or project) from the Neon SQL Editor.
--
-- Also needed on the branch (Neon Console, or the Neon API/MCP):
--   * Neon Auth (Managed Better Auth), email and password on.
--   * Auth → trusted domains: https://ripponmarshall-netizen.github.io
--   * Data API on neondb, auth provider Neon Auth, no default grants,
--     CORS allowed origins:
--       https://ripponmarshall-netizen.github.io,http://localhost:8080
--     (localhost is only for testing; drop it to lock the API to the app).
--   * Then refresh the Data API's schema cache.
-- The auth and Data API URLs go in cloud.jsx (CLOUD_AUTH_URL, CLOUD_DATA_URL).

CREATE TABLE public.app_state (
  user_id text PRIMARY KEY DEFAULT (auth.user_id()),
  data jsonb NOT NULL,
  rev bigint NOT NULL DEFAULT 1,
  device text CHECK (device IS NULL OR length(device) <= 80),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_state_data_object CHECK (jsonb_typeof(data) = 'object'),
  CONSTRAINT app_state_data_size CHECK (pg_column_size(data) < 5000000)
);

COMMENT ON TABLE public.app_state IS 'Night Shift Calculator: one row per signed-in user holding the app''s saved state (the same JSON as a Backup file). rev counts saves, for conflict checks.';

CREATE FUNCTION public.app_state_stamp() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- The server, not the client, numbers each save and stamps its time, so a
  -- client can't rewind rev and slip past another device's save.
  IF TG_OP = 'INSERT' THEN
    NEW.rev := 1;
  ELSE
    NEW.user_id := OLD.user_id;
    NEW.rev := OLD.rev + 1;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER app_state_stamp BEFORE INSERT OR UPDATE ON public.app_state
  FOR EACH ROW EXECUTE FUNCTION public.app_state_stamp();

-- Each signed-in person reaches only their own row; nobody else's, and no
-- one at all without signing in (anonymous has no grants).
ALTER TABLE public.app_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_state FORCE ROW LEVEL SECURITY;
CREATE POLICY app_state_select_own ON public.app_state FOR SELECT TO authenticated
  USING ((SELECT auth.user_id()) = user_id);
CREATE POLICY app_state_insert_own ON public.app_state FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.user_id()) = user_id);
CREATE POLICY app_state_update_own ON public.app_state FOR UPDATE TO authenticated
  USING ((SELECT auth.user_id()) = user_id) WITH CHECK ((SELECT auth.user_id()) = user_id);
CREATE POLICY app_state_delete_own ON public.app_state FOR DELETE TO authenticated
  USING ((SELECT auth.user_id()) = user_id);

-- Only data and device can be written; user_id, rev and updated_at come from
-- the defaults and the trigger.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, DELETE ON public.app_state TO authenticated;
GRANT INSERT (data, device), UPDATE (data, device) ON public.app_state TO authenticated;
REVOKE ALL ON FUNCTION public.app_state_stamp() FROM PUBLIC;
