CREATE TABLE public.archived_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  home_team_id uuid,
  away_team_id uuid,
  home_name text NOT NULL,
  away_name text NOT NULL,
  league text NOT NULL DEFAULT '',
  kickoff timestamptz NOT NULL,
  home_score integer,
  away_score integer,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.archived_matches TO service_role;
ALTER TABLE public.archived_matches ENABLE ROW LEVEL SECURITY;
CREATE INDEX archived_matches_deleted_at_idx ON public.archived_matches (deleted_at DESC);

CREATE OR REPLACE FUNCTION public.remove_match(p_match uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupons uuid[];
  v_coupon uuid;
BEGIN
  INSERT INTO archived_matches (home_team_id, away_team_id, home_name, away_name, league, kickoff, home_score, away_score)
  SELECT m.home_team_id, m.away_team_id, h.name, a.name, m.league, m.kickoff, m.home_score, m.away_score
  FROM matches m
  JOIN teams h ON h.id = m.home_team_id
  JOIN teams a ON a.id = m.away_team_id
  WHERE m.id = p_match;
  SELECT array_agg(DISTINCT coupon_id) INTO v_coupons FROM coupon_selections WHERE match_id = p_match AND status = 'pending';
  UPDATE coupon_selections SET status = 'void' WHERE match_id = p_match AND status = 'pending';
  DELETE FROM matches WHERE id = p_match;
  IF v_coupons IS NOT NULL THEN
    FOREACH v_coupon IN ARRAY v_coupons LOOP
      PERFORM evaluate_coupon(v_coupon);
    END LOOP;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.remove_match(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_match(uuid) TO service_role;