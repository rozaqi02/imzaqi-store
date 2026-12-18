begin;

set local lock_timeout = '5s';

alter table public.product_variants add column if not exists restocked_at timestamptz;

-- PostgREST writes from the admin use the authenticated role. Checkout
-- and stock restoration run as the owner of their SECURITY DEFINER RPCs.
create or replace function public.record_variant_restock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    new.restocked_at := statement_timestamp();
  end if;
  return new;
end;
$$;

drop trigger if exists record_variant_restock on public.product_variants;
create trigger record_variant_restock
before update of stock on public.product_variants
for each row when (new.stock > old.stock)
execute function public.record_variant_restock();

revoke execute on function public.record_variant_restock() from public, anon, authenticated;

create or replace function public.get_storefront_sales_summary()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with completed_orders as (
    select items from public.orders where status = 'done'
  ), sold_items as (
    select item->>'product_id' as product_id,
           case when item->>'qty' ~ '^-?[0-9]{1,9}$'
                then greatest(0, (item->>'qty')::integer)
                else 1 end as quantity
    from completed_orders o
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end
    ) as item
  ), top_products as (
    select p.id as product_id, sum(si.quantity) as total_sold, p.sort_order
    from sold_items si
    join public.products p on p.id::text = si.product_id
    where p.is_active and si.quantity > 0 and exists (
      select 1 from public.product_variants pv where pv.product_id = p.id and pv.is_active
    )
    group by p.id
    order by total_sold desc, p.sort_order, p.id
    limit 5
  )
  select jsonb_build_object(
    'total_orders', (select count(*) from public.orders),
    'top_products', coalesce((
      select jsonb_agg(jsonb_build_object('product_id', product_id, 'total_sold', total_sold)
                       order by total_sold desc, sort_order, product_id)
      from top_products
    ), '[]'::jsonb)
  );
$$;

revoke execute on function public.get_storefront_sales_summary() from public;
grant execute on function public.get_storefront_sales_summary() to anon, authenticated;

-- Pindahkan manfaat yang sama ke deskripsi produk jika teks hasil audit masih cocok.
with updated_product as (
  update public.products p
  set description = 'Pilih ChatGPT Plus atau Business dengan akun Sharing, akun Private, atau undangan email.'
      || E'\n\nKedua paket Plus Private yang memakai akun dari toko mencakup akses Codex. Masa garansi tercantum pada masing-masing paket.',
      updated_at = statement_timestamp()
  where p.slug = 'chatgpt-plus'
    and p.description = 'Pilih paket ChatGPT Plus atau Business. Jenis akses mencakup akun Sharing, akun Private, dan undangan melalui email sesuai paket.'
    and (select count(*) from public.product_variants v
         where v.product_id = p.id and v.is_active
           and v.name in ('Plus Private (Akun dari Toko)', 'Plus Private (Akun dari Toko, Garansi Penuh)')
           and v.description = 'Akun ChatGPT Plus pribadi dari toko dengan akses Codex.') = 2
  returning p.id
)
update public.product_variants v
set description = null, updated_at = statement_timestamp()
from updated_product p
where v.product_id = p.id and v.is_active
  and v.name in ('Plus Private (Akun dari Toko)', 'Plus Private (Akun dari Toko, Garansi Penuh)')
  and v.description = 'Akun ChatGPT Plus pribadi dari toko dengan akses Codex.';

commit;
