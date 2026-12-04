CREATE TABLE public.admin_logins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.admin_logins TO service_role;
ALTER TABLE public.admin_logins ENABLE ROW LEVEL SECURITY;
CREATE INDEX admin_logins_created_at_idx ON public.admin_logins (created_at DESC);