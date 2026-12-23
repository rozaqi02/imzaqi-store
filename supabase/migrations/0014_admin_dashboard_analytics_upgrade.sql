-- ============================================================================
-- 0014_admin_dashboard_analytics_upgrade.sql
-- RPC analitik admin terpadu: 1x query hitung status pesanan, penjualan katalog
-- berbasis order_items sesuai jendela waktu, sinyal restock/gagal bayar funnel,
-- serta penanda pengingat perpanjangan (renewal).
-- Aman dijalankan ulang (idempoten).
-- ============================================================================

BEGIN;

-- 1) Hitung semua status pesanan + jumlah lapor bayar terlambat dalam 1 RPC
CREATE OR REPLACE FUNCTION public.get_admin_order_counts()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_by_status jsonb;
  v_total bigint;
  v_live bigint;
  v_done bigint;
  v_cancelled bigint;
  v_paid_reported bigint;
  v_late_payment bigint;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT COALESCE(jsonb_object_agg(status, cnt), '{}'::jsonb)
    INTO v_by_status
    FROM (
      SELECT COALESCE(status, 'pending') AS status, COUNT(*)::bigint AS cnt
        FROM public.orders
       GROUP BY 1
    ) s;

  SELECT
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE COALESCE(status, 'pending') IN ('pending', 'pending_payment', 'paid_reported', 'processing'))::bigint,
    COUNT(*) FILTER (WHERE status = 'done')::bigint,
    COUNT(*) FILTER (WHERE status IN ('cancelled', 'expired'))::bigint,
    COUNT(*) FILTER (WHERE status = 'paid_reported')::bigint,
    COUNT(*) FILTER (WHERE late_payment_report = true AND COALESCE(status, 'pending') IN ('pending', 'pending_payment', 'paid_reported', 'processing'))::bigint
    INTO v_total, v_live, v_done, v_cancelled, v_paid_reported, v_late_payment
    FROM public.orders;

  RETURN jsonb_build_object(
    'total', COALESCE(v_total, 0),
    'live', COALESCE(v_live, 0),
    'done', COALESCE(v_done, 0),
    'cancelled', COALESCE(v_cancelled, 0),
    'paid_reported', COALESCE(v_paid_reported, 0),
    'late_payment', COALESCE(v_late_payment, 0),
    'by_status', COALESCE(v_by_status, '{}'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_order_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_order_counts() TO authenticated;

-- 2) Agregasi Produk Terlaris, Kategori, & Penggunaan Promo akurat sesuai jendela waktu
CREATE OR REPLACE FUNCTION public.get_admin_catalog_sales(p_days integer DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(COALESCE(p_days, 7), 365));
  v_start timestamptz := ((now() AT TIME ZONE 'Asia/Jakarta')::date - (v_days - 1))::timestamp AT TIME ZONE 'Asia/Jakarta';
  v_top_products jsonb;
  v_categories jsonb;
  v_promos jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  WITH done_items AS (
    SELECT
      oi.product_id,
      COALESCE(NULLIF(trim(oi.product_name), ''), p.name, 'Produk') AS product_name,
      COALESCE(p.category, 'other') AS category,
      oi.qty,
      (oi.price_idr::bigint * oi.qty) AS gross_idr,
      (oi.unit_cost_idr::bigint * oi.qty) AS cost_idr
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.products p ON p.id = oi.product_id
    WHERE o.status = 'done'
      AND o.created_at >= v_start
  )
  SELECT COALESCE(
    jsonb_agg(row_to_json(tp) ORDER BY tp.revenue DESC, tp.quantity DESC),
    '[]'::jsonb
  )
  INTO v_top_products
  FROM (
    SELECT
      product_name AS name,
      SUM(qty)::bigint AS quantity,
      SUM(gross_idr)::bigint AS revenue,
      SUM(gross_idr - cost_idr)::bigint AS profit
    FROM done_items
    GROUP BY product_name
    ORDER BY SUM(gross_idr) DESC, SUM(qty) DESC
    LIMIT 6
  ) tp;

  WITH done_items AS (
    SELECT
      COALESCE(p.category, 'other') AS category,
      oi.qty,
      (oi.price_idr::bigint * oi.qty) AS gross_idr
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.products p ON p.id = oi.product_id
    WHERE o.status = 'done'
      AND o.created_at >= v_start
  )
  SELECT COALESCE(
    jsonb_agg(row_to_json(cat) ORDER BY cat.revenue DESC),
    '[]'::jsonb
  )
  INTO v_categories
  FROM (
    SELECT
      category,
      SUM(qty)::bigint AS quantity,
      SUM(gross_idr)::bigint AS revenue
    FROM done_items
    GROUP BY category
    ORDER BY SUM(gross_idr) DESC
    LIMIT 6
  ) cat;

  SELECT COALESCE(
    jsonb_agg(row_to_json(pr) ORDER BY pr.orders DESC, pr.revenue DESC),
    '[]'::jsonb
  )
  INTO v_promos
  FROM (
    SELECT
      UPPER(trim(o.promo_code)) AS code,
      COUNT(*)::bigint AS orders,
      COALESCE(SUM(o.total_idr), 0)::bigint AS revenue
    FROM public.orders o
    WHERE o.status = 'done'
      AND o.created_at >= v_start
      AND NULLIF(trim(COALESCE(o.promo_code, '')), '') IS NOT NULL
    GROUP BY UPPER(trim(o.promo_code))
    ORDER BY COUNT(*) DESC, SUM(o.total_idr) DESC
    LIMIT 6
  ) pr;

  RETURN jsonb_build_object(
    'days', v_days,
    'top_products', COALESCE(v_top_products, '[]'::jsonb),
    'categories', COALESCE(v_categories, '[]'::jsonb),
    'promo_usage', COALESCE(v_promos, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_catalog_sales(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_catalog_sales(integer) TO authenticated;

-- 3) Sinyal funnel penting: permintaan restock & pembayaran gagal
CREATE OR REPLACE FUNCTION public.get_admin_funnel_signals(p_days integer DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_days integer := GREATEST(1, LEAST(COALESCE(p_days, 7), 90));
  v_start timestamptz := now() - make_interval(days => v_days);
  v_payment_failed bigint := 0;
  v_restock_total bigint := 0;
  v_restock_by_variant jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT COUNT(*)::bigint
    INTO v_payment_failed
    FROM public.funnel_events
   WHERE event_name = 'payment_failed'
     AND created_at >= v_start;

  SELECT COUNT(*)::bigint
    INTO v_restock_total
    FROM public.funnel_events
   WHERE event_name = 'restock_request'
     AND created_at >= v_start;

  SELECT COALESCE(jsonb_agg(row_to_json(r) ORDER BY r.requests DESC), '[]'::jsonb)
    INTO v_restock_by_variant
    FROM (
      SELECT
        fe.variant_id,
        fe.product_id,
        COUNT(*)::bigint AS requests
      FROM public.funnel_events fe
      WHERE fe.event_name = 'restock_request'
        AND fe.created_at >= v_start
        AND (fe.variant_id IS NOT NULL OR fe.product_id IS NOT NULL)
      GROUP BY fe.variant_id, fe.product_id
      ORDER BY COUNT(*) DESC
      LIMIT 10
    ) r;

  RETURN jsonb_build_object(
    'days', v_days,
    'payment_failed', COALESCE(v_payment_failed, 0),
    'restock_total', COALESCE(v_restock_total, 0),
    'restock_by_variant', COALESCE(v_restock_by_variant, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_funnel_signals(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_funnel_signals(integer) TO authenticated;

-- 4) Tandai order_item sudah diingatkan perpanjangan (renewal)
CREATE OR REPLACE FUNCTION public.mark_renewal_reminded(p_order_item_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  UPDATE public.order_items
     SET renewal_reminded_at = v_now
   WHERE id = p_order_item_id;

  RETURN v_now;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_renewal_reminded(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_renewal_reminded(uuid) TO authenticated;

COMMIT;
