ALTER TABLE public.matches ADD COLUMN cancelled boolean NOT NULL DEFAULT false;
ALTER TABLE public.archived_matches ADD COLUMN cancelled boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.cancel_match(p_match uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupons uuid[];
  v_coupon uuid;
BEGIN
  UPDATE matches SET cancelled = true WHERE id = p_match AND home_score IS NULL AND NOT cancelled;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_SETTLED'; END IF;
  SELECT array_agg(DISTINCT coupon_id) INTO v_coupons FROM coupon_selections WHERE match_id = p_match AND status = 'pending';
  UPDATE coupon_selections SET status = 'void' WHERE match_id = p_match AND status = 'pending';
  IF v_coupons IS NOT NULL THEN
    FOREACH v_coupon IN ARRAY v_coupons LOOP
      PERFORM evaluate_coupon(v_coupon);
    END LOOP;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cancel_match(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_match(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.settle_match(p_match uuid, p_home int, p_away int, p_keys text[])
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupon uuid;
BEGIN
  IF p_home < 0 OR p_away < 0 THEN RAISE EXCEPTION 'BAD_SCORE'; END IF;
  UPDATE matches SET home_score = p_home, away_score = p_away WHERE id = p_match AND home_score IS NULL AND NOT cancelled;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_SETTLED'; END IF;

  UPDATE coupon_selections
    SET status = CASE WHEN market_key = ANY(p_keys) THEN 'won' ELSE 'lost' END
    WHERE match_id = p_match AND status = 'pending';

  FOR v_coupon IN SELECT DISTINCT coupon_id FROM coupon_selections WHERE match_id = p_match LOOP
    PERFORM evaluate_coupon(v_coupon);
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.settle_match(uuid, int, int, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_match(uuid, int, int, text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.remove_match(p_match uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_coupons uuid[];
  v_coupon uuid;
BEGIN
  INSERT INTO archived_matches (home_team_id, away_team_id, home_name, away_name, league, kickoff, home_score, away_score, cancelled)
  SELECT m.home_team_id, m.away_team_id, h.name, a.name, m.league, m.kickoff, m.home_score, m.away_score, m.cancelled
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

CREATE OR REPLACE FUNCTION public.place_coupon(p_player uuid, p_stake numeric, p_picks jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  v_balance numeric;
  v_total numeric := 1;
  v_coupon uuid;
  v_pick jsonb;
  v_match record;
  v_odd numeric;
  v_count int;
  v_label text;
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
    SELECT m.id, m.kickoff, m.home_score, m.cancelled, m.odds, m.extras, h.name AS home_name, a.name AS away_name
      INTO v_match
      FROM matches m
      JOIN teams h ON h.id = m.home_team_id
      JOIN teams a ON a.id = m.away_team_id
      WHERE m.id = (v_pick->>'match_id')::uuid;
    IF NOT FOUND OR v_match.home_score IS NOT NULL OR v_match.cancelled OR v_match.kickoff <= now() THEN
      RAISE EXCEPTION 'CLOSED';
    END IF;
    v_odd := (v_match.odds->>(v_pick->>'key'))::numeric;
    IF v_odd IS NULL OR v_odd < 1.01 THEN RAISE EXCEPTION 'CLOSED'; END IF;
    v_total := v_total * v_odd;
    SELECT (g->>'title') || ': ' || (o->>'label') INTO v_label
      FROM jsonb_array_elements(v_match.extras) g, jsonb_array_elements(g->'options') o
      WHERE o->>'key' = v_pick->>'key'
      LIMIT 1;
    INSERT INTO coupon_selections (coupon_id, match_id, market_key, odd, home_name, away_name, label)
      VALUES (v_coupon, v_match.id, v_pick->>'key', v_odd, v_match.home_name, v_match.away_name, v_label);
  END LOOP;

  UPDATE coupons SET total_odds = round(v_total, 2) WHERE id = v_coupon;
  UPDATE players SET balance = balance - p_stake WHERE id = p_player;
  RETURN v_coupon;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.place_coupon(uuid, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_coupon(uuid, numeric, jsonb) TO service_role;