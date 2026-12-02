ALTER TABLE public.matches ADD COLUMN home_score int, ADD COLUMN away_score int;

CREATE TABLE public.players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_key text NOT NULL UNIQUE,
  balance numeric(14,2) NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.players TO service_role;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  stake numeric(14,2) NOT NULL,
  total_odds numeric(14,2) NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  payout numeric(14,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.coupons TO service_role;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE INDEX coupons_player_idx ON public.coupons (player_id, created_at DESC);

CREATE TABLE public.coupon_selections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE CASCADE,
  match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL,
  market_key text NOT NULL,
  odd numeric(8,2) NOT NULL,
  home_name text NOT NULL,
  away_name text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
);
GRANT ALL ON public.coupon_selections TO service_role;
ALTER TABLE public.coupon_selections ENABLE ROW LEVEL SECURITY;
CREATE INDEX coupon_selections_coupon_idx ON public.coupon_selections (coupon_id);
CREATE INDEX coupon_selections_match_idx ON public.coupon_selections (match_id);

CREATE OR REPLACE FUNCTION public.place_coupon(p_player uuid, p_stake numeric, p_picks jsonb)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_balance numeric;
  v_total numeric := 1;
  v_coupon uuid;
  v_pick jsonb;
  v_match record;
  v_odd numeric;
  v_count int;
BEGIN
  IF p_stake IS NULL OR p_stake < 1 OR p_stake <> floor(p_stake) THEN
    RAISE EXCEPTION 'BAD_STAKE';
  END IF;
  v_count := jsonb_array_length(p_picks);
  IF v_count < 1 OR v_count > 20 THEN
    RAISE EXCEPTION 'BAD_PICKS';
  END IF;
  IF (SELECT count(DISTINCT e->>'match_id') FROM jsonb_array_elements(p_picks) e) <> v_count THEN
    RAISE EXCEPTION 'BAD_PICKS';
  END IF;

  SELECT balance INTO v_balance FROM players WHERE id = p_player FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NO_PLAYER'; END IF;
  IF v_balance < p_stake THEN RAISE EXCEPTION 'INSUFFICIENT'; END IF;

  INSERT INTO coupons (player_id, stake, total_odds) VALUES (p_player, p_stake, 1) RETURNING id INTO v_coupon;

  FOR v_pick IN SELECT * FROM jsonb_array_elements(p_picks) LOOP
    SELECT m.id, m.kickoff, m.home_score, m.odds, h.name AS home_name, a.name AS away_name
      INTO v_match
      FROM matches m
      JOIN teams h ON h.id = m.home_team_id
      JOIN teams a ON a.id = m.away_team_id
      WHERE m.id = (v_pick->>'match_id')::uuid;
    IF NOT FOUND OR v_match.home_score IS NOT NULL OR v_match.kickoff <= now() THEN
      RAISE EXCEPTION 'CLOSED';
    END IF;
    v_odd := (v_match.odds->>(v_pick->>'key'))::numeric;
    IF v_odd IS NULL OR v_odd < 1.01 THEN RAISE EXCEPTION 'CLOSED'; END IF;
    v_total := v_total * v_odd;
    INSERT INTO coupon_selections (coupon_id, match_id, market_key, odd, home_name, away_name)
      VALUES (v_coupon, v_match.id, v_pick->>'key', v_odd, v_match.home_name, v_match.away_name);
  END LOOP;

  UPDATE coupons SET total_odds = round(v_total, 2) WHERE id = v_coupon;
  UPDATE players SET balance = balance - p_stake WHERE id = p_player;
  RETURN v_coupon;
END;
$$;

CREATE OR REPLACE FUNCTION public.evaluate_coupon(p_coupon uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupon record;
  v_sel record;
  v_product numeric := 1;
  v_all_void boolean := true;
  v_payout numeric;
BEGIN
  SELECT * INTO v_coupon FROM coupons WHERE id = p_coupon AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  IF EXISTS (SELECT 1 FROM coupon_selections WHERE coupon_id = p_coupon AND status = 'lost') THEN
    UPDATE coupons SET status = 'lost' WHERE id = p_coupon;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM coupon_selections WHERE coupon_id = p_coupon AND status = 'pending') THEN
    RETURN;
  END IF;

  FOR v_sel IN SELECT odd, status FROM coupon_selections WHERE coupon_id = p_coupon LOOP
    IF v_sel.status = 'won' THEN
      v_product := v_product * v_sel.odd;
      v_all_void := false;
    END IF;
  END LOOP;

  v_payout := round(v_coupon.stake * v_product, 2);
  UPDATE coupons SET status = CASE WHEN v_all_void THEN 'void' ELSE 'won' END, payout = v_payout WHERE id = p_coupon;
  UPDATE players SET balance = balance + v_payout WHERE id = v_coupon.player_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_match(p_match uuid, p_home int, p_away int, p_keys text[])
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupon uuid;
BEGIN
  IF p_home < 0 OR p_away < 0 THEN RAISE EXCEPTION 'BAD_SCORE'; END IF;
  UPDATE matches SET home_score = p_home, away_score = p_away WHERE id = p_match AND home_score IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_SETTLED'; END IF;

  UPDATE coupon_selections
    SET status = CASE WHEN market_key = ANY(p_keys) THEN 'won' ELSE 'lost' END
    WHERE match_id = p_match AND status = 'pending';

  FOR v_coupon IN SELECT DISTINCT coupon_id FROM coupon_selections WHERE match_id = p_match LOOP
    PERFORM evaluate_coupon(v_coupon);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_match(p_match uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupons uuid[];
  v_coupon uuid;
BEGIN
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

REVOKE EXECUTE ON FUNCTION public.place_coupon(uuid, numeric, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.evaluate_coupon(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.settle_match(uuid, int, int, text[]) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.remove_match(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_coupon(uuid, numeric, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.evaluate_coupon(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_match(uuid, int, int, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.remove_match(uuid) TO service_role;