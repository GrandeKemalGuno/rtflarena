ALTER TABLE public.matches ADD COLUMN favorite text CHECK (favorite IN ('home','away'));
ALTER TABLE public.matches ADD COLUMN extras jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.coupon_selections ADD COLUMN label text;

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
    SELECT m.id, m.kickoff, m.home_score, m.odds, m.extras, h.name AS home_name, a.name AS away_name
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