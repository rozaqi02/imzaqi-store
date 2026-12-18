-- =============================================================================
-- verify_production.sql — JALANKAN DI SUPABASE DASHBOARD (SQL EDITOR), READ-ONLY
-- Tujuan: membandingkan skema/RPC PRODUKSI yang sebenarnya dengan
--         supabase/migrations/0001_baseline.sql (yang masih hasil rekonstruksi).
-- Aman: hanya SELECT / introspeksi. TIDAK mengubah apa pun.
-- Cara: buka Project → SQL Editor → New query → tempel bagian ini → Run.
-- =============================================================================

-- 1) DAFTAR TABEL di schema public
select table_name
from information_schema.tables
where table_schema = 'public'
order by table_name;

-- 2) DAFTAR FUNCTION/RPC + signature + definisi lengkap (untuk diff vs baseline)
select p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname;

-- 3) STATUS RLS per tabel (harus true untuk semua tabel yang punya policy anon)
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by c.relname;

-- 4) POLICY per tabel (nama + command + role)
select schemaname, tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- 5) KOLOM tabel public (cek kecocokan dengan definisi di repo)
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

-- 6) INDEX tabel public, termasuk indeks unik dan kandidat indeks duplikat
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
order by tablename, indexname;

-- 7) CONSTRAINT tabel public, termasuk tindakan FK dan status validasi data lama
select t.relname as table_name, c.conname, c.convalidated,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
order by t.relname, c.conname;

-- 8) GRANT EXECUTE ke anon/authenticated pada RPC (cek apakah sudah ada)
select grantee, routine_name
from information_schema.routine_privileges
where routine_schema = 'public'
  and grantee in ('anon','authenticated')
order by routine_name, grantee;

-- 9) Cek pola admin_users: apakah user_id UUID (pola Supabase Auth) atau email-based (lama)?
select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'admin_users'
order by ordinal_position;

-- 10) Pemeriksaan data sebelum migrasi 0011 (hanya jumlah, tanpa detail pelanggan)
select 'duplicate_order_code_groups' as check_name, count(*) as issue_count
from (
  select upper(order_code)
  from public.orders
  where order_code is not null
  group by upper(order_code)
  having count(*) > 1
) duplicates
union all
select 'invalid_variant_values', count(*)
from public.product_variants
where price_idr < 0 or stock < 0 or sold_count < 0
union all
select 'invalid_order_item_values', count(*)
from public.order_items
where price_idr < 0 or qty <= 0
union all
select 'invalid_promo_usage', count(*)
from public.promo_codes
where max_uses < 0 or used_count < 0
union all
select 'invalid_flash_sale_period', count(*)
from public.flash_sales
where ends_at <= starts_at;
