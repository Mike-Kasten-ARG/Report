-- Normalize crm_activities.account_cust_num from nte_customer UUID → Inform cust_num TEXT.
-- CRM_DATABASE_URL only. UPDATE crm_* rows. NEVER ALTER NTE_*. NEVER ALTER crm_* schema.
--
--   psql "$CRM_DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/crm-normalize-account-cust-num.sql
--
-- Writers now persist Inform text (informCustNumText). This heals leftover UUID rows
-- so manager inactivity can join nte_so_h.cust_num → crm_activities.account_cust_num.

DO $$
DECLARE
  id_col text;
  inform_col text;
  acct_col text;
  cust_col text;
  src_expr text;
  uuid_re text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
BEGIN
  SELECT column_name INTO id_col
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'nte_customer'
     AND column_name IN ('id', 'nte_customer_id')
   ORDER BY CASE column_name WHEN 'id' THEN 1 ELSE 2 END
   LIMIT 1;

  SELECT column_name INTO inform_col
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'nte_customer'
     AND column_name IN ('inform_customer_id', 'inform_cust_id', 'cust_num')
   ORDER BY CASE column_name
     WHEN 'inform_customer_id' THEN 1
     WHEN 'inform_cust_id' THEN 2
     ELSE 3
   END
   LIMIT 1;

  SELECT column_name INTO acct_col
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'nte_customer'
     AND column_name IN ('account_number', 'account_no', 'acct_num', 'cust_num')
   ORDER BY CASE column_name
     WHEN 'account_number' THEN 1
     WHEN 'account_no' THEN 2
     WHEN 'acct_num' THEN 3
     ELSE 4
   END
   LIMIT 1;

  SELECT column_name INTO cust_col
    FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'nte_customer'
     AND column_name = 'cust_num'
   LIMIT 1;

  IF id_col IS NULL THEN
    RAISE NOTICE 'nte_customer id column missing — skip crm_* normalize';
    RETURN;
  END IF;

  src_expr := 'NULL';
  IF inform_col IS NOT NULL THEN
    src_expr := 'NULLIF(TRIM(c.' || quote_ident(inform_col) || '::text), '''')';
  END IF;
  IF acct_col IS NOT NULL THEN
    src_expr := 'COALESCE(' || src_expr || ', NULLIF(TRIM(c.' || quote_ident(acct_col) || '::text), ''''))';
  END IF;
  IF cust_col IS NOT NULL AND cust_col IS DISTINCT FROM inform_col AND cust_col IS DISTINCT FROM acct_col THEN
    src_expr := 'COALESCE(' || src_expr || ', NULLIF(TRIM(c.' || quote_ident(cust_col) || '::text), ''''))';
  END IF;

  -- crm_activities.account_cust_num
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_activities' AND column_name = 'account_cust_num'
  ) THEN
    EXECUTE format(
      'UPDATE public.crm_activities a
          SET account_cust_num = resolved.inform
         FROM (
           SELECT TRIM(c.%I::text) AS id_text, TRIM(%s) AS inform
             FROM public.nte_customer c
         ) resolved
        WHERE a.account_cust_num ~* %L
          AND TRIM(a.account_cust_num) = resolved.id_text
          AND resolved.inform IS NOT NULL
          AND resolved.inform !~* %L',
      id_col, src_expr, uuid_re, uuid_re
    );
  END IF;

  -- crm_activities.customer_id (same Inform text when it still holds a UUID)
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_activities' AND column_name = 'customer_id'
  ) THEN
    EXECUTE format(
      'UPDATE public.crm_activities a
          SET customer_id = resolved.inform
         FROM (
           SELECT TRIM(c.%I::text) AS id_text, TRIM(%s) AS inform
             FROM public.nte_customer c
         ) resolved
        WHERE a.customer_id ~* %L
          AND TRIM(a.customer_id) = resolved.id_text
          AND resolved.inform IS NOT NULL
          AND resolved.inform !~* %L',
      id_col, src_expr, uuid_re, uuid_re
    );
  END IF;

  -- crm_opportunities.nte_customer_id
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'crm_opportunities' AND column_name = 'nte_customer_id'
  ) THEN
    EXECUTE format(
      'UPDATE public.crm_opportunities o
          SET nte_customer_id = resolved.inform
         FROM (
           SELECT TRIM(c.%I::text) AS id_text, TRIM(%s) AS inform
             FROM public.nte_customer c
         ) resolved
        WHERE o.nte_customer_id ~* %L
          AND TRIM(o.nte_customer_id) = resolved.id_text
          AND resolved.inform IS NOT NULL
          AND resolved.inform !~* %L',
      id_col, src_expr, uuid_re, uuid_re
    );
  END IF;
END $$;
