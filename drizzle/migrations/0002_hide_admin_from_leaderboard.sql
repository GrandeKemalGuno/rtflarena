ALTER TABLE public.players ADD COLUMN is_admin boolean NOT NULL DEFAULT false;
UPDATE public.players SET is_admin = true WHERE name_key = 'rtflbet';