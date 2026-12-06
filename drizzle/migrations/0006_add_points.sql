CREATE OR REPLACE FUNCTION public.add_points(p_player uuid, p_amount numeric)
RETURNS numeric
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_balance numeric;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 OR p_amount > 1000000 OR p_amount <> trunc(p_amount) THEN
    RAISE EXCEPTION 'BAD_AMOUNT';
  END IF;
  UPDATE players SET balance = balance + p_amount
  WHERE id = p_player AND is_admin = false
  RETURNING balance INTO v_balance;
  IF v_balance IS NULL THEN
    RAISE EXCEPTION 'NO_PLAYER';
  END IF;
  RETURN v_balance;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.add_points(uuid, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_points(uuid, numeric) TO service_role;