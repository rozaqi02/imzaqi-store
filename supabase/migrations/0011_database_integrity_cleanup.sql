-- Rapikan integritas pesanan, katalog, dan promo tanpa mengubah data historis.
-- Cek jumlah anomali dengan verify_production.sql sebelum menjalankan migrasi.

begin;

set local lock_timeout = '5s';

-- RPC status dan pembayaran mencari UPPER(order_code). Kode NULL dari
-- pesanan lama tetap diperbolehkan. Jika ada benturan, seluruh migrasi batal.
create unique index orders_order_code_upper_uidx
  on public.orders (upper(order_code));

-- Lindungi penulisan baru. Baris lama dapat ditinjau sebelum validasi penuh.
alter table public.product_variants
  add constraint product_variants_nonnegative_values_check
  check (price_idr >= 0 and stock >= 0 and sold_count >= 0) not valid;

alter table public.order_items
  add constraint order_items_price_qty_check
  check (price_idr >= 0 and qty > 0) not valid;

alter table public.promo_codes
  add constraint promo_codes_nonnegative_usage_check
  check (max_uses >= 0 and used_count >= 0) not valid;

alter table public.flash_sales
  add constraint flash_sales_valid_period_check
  check (ends_at > starts_at) not valid;

-- Hapus indeks lama hanya jika kedua indeks sehat dan definisinya sama.
-- Perbandingan mengabaikan nama indeks, dengan tabel dan seluruh definisi
-- sisanya tetap diperiksa agar perbedaan antar lingkungan tidak tertimpa.
do $$
declare
  duplicate_index record;
begin
  for duplicate_index in
    select * from (values
      ('idx_orders_status_created', 'idx_orders_status_created_at'),
      ('funnel_events_created_at_idx', 'idx_funnel_events_created_at'),
      ('funnel_events_session_idx', 'idx_funnel_events_session'),
      ('funnel_events_event_name_idx', 'idx_funnel_events_name_created')
    ) as candidates(old_name, retained_name)
  loop
    if exists (
      select 1
      from pg_index old_index
      join pg_index retained_index on retained_index.indrelid = old_index.indrelid
      where old_index.indexrelid = to_regclass(format('public.%I', duplicate_index.old_name))
        and retained_index.indexrelid = to_regclass(format('public.%I', duplicate_index.retained_name))
        and old_index.indisvalid and old_index.indisready and old_index.indislive
        and retained_index.indisvalid and retained_index.indisready and retained_index.indislive
        and not old_index.indisunique and not retained_index.indisunique
        and not old_index.indisclustered and not old_index.indisreplident
        and regexp_replace(pg_get_indexdef(old_index.indexrelid), '^CREATE INDEX [^ ]+ ON ', '')
          = regexp_replace(pg_get_indexdef(retained_index.indexrelid), '^CREATE INDEX [^ ]+ ON ', '')
    ) then
      execute format('drop index public.%I', duplicate_index.old_name);
    end if;
  end loop;
end $$;

commit;
