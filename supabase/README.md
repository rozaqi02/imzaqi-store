# Supabase admin setup

## Cara daftar admin (pakai tabel `admin_users`)

Jalankan di **Supabase SQL Editor** (ganti email):

```sql
INSERT INTO public.admin_users (user_id, email)
SELECT id, email FROM auth.users WHERE email = 'admin@email.com'
ON CONFLICT (user_id) DO NOTHING;
```

Cek sudah masuk:

```sql
SELECT * FROM public.admin_users;
```

Setelah insert ke `admin_users`, **logout lalu login ulang** di `/admin`.

## Riwayat migrasi

| File | Cakupan |
|---|---|
| `0001_baseline.sql` | Rekonstruksi awal tabel dan fungsi RPC |
| `0002_funnel_objects.sql` | Analitik funnel |
| `0002_hardening.sql` | Indeks pendukung dan keunikan klaim promo pada tahap awal |
| `0003_stock_and_order_enhancements.sql` | Reservasi stok dan checkout |
| `0004_fix_order_closed_and_status_transitions.sql` | Transisi status dan pelepasan reservasi |
| `0005_sync_improvements.sql` | Funnel, restock, testimoni, referral, dan pelaporan pembayaran |
| `0006_sync_get_order_public.sql` | Bentuk respons cek status pesanan |
| `0007_security_and_stock_hardening.sql` | RLS, hak akses RPC, harga server-side, dan pelepasan stok |
| `0008_stage2_features_cleanup_and_business.sql` | Funnel, pembayaran, HPP, perpanjangan, dan audit admin |
| `0009_fix_create_order_ambiguous_id.sql` | Perbaikan referensi kolom ambigu di RPC checkout |
| `0010_testimonials_product_category.sql` | Produk dan kategori opsional pada testimoni |
| `0011_database_integrity_cleanup.sql` | Keunikan kode pesanan, batas nilai katalog dan transaksi, serta indeks duplikat |
| `0012_storefront_catalog_accuracy.sql` | Waktu penambahan stok, ringkasan penjualan beranda, dan perapian deskripsi ChatGPT |

Skema tabel yang dikirim untuk peninjauan berisi 21 tabel `public`. Riwayat repo
juga mendefinisikan `restock_requests` pada `0005`, sementara tabel itu tidak
tercantum di skema kiriman. Gunakan [verify_production.sql](verify_production.sql)
untuk memeriksa tabel, RLS, RPC, indeks, dan constraint di proyek Supabase yang
sedang dipakai. Baseline direkonstruksi dari versi sebelumnya dan dapat menimpa
definisi fungsi live. Riwayat juga punya dua file dengan versi `0002`, sehingga
perlu rekonsiliasi riwayat sebelum menjalankan seluruh rantai melalui CLI.

## Penerapan migrasi 0011

1. Jalankan bagian 10 dari [verify_production.sql](verify_production.sql) di SQL
   Editor pada salinan database. `duplicate_order_code_groups` harus `0` agar
   indeks unik bisa dibuat. Jika ada benturan, cocokkan kode dengan transaksi
   aslinya sebelum mengubah data.
2. Jalankan [0011_database_integrity_cleanup.sql](migrations/0011_database_integrity_cleanup.sql)
   sekali di salinan tersebut dan cek alur checkout serta perubahan stok. Indeks
   unik dibangun dalam transaksi dan bisa menahan penulisan ke `orders`. Pilih
   waktu sepi jika menerapkannya di produksi.
3. Setelah penerapan, cek bagian 6 untuk `orders_order_code_upper_uidx` dan bagian
   7 untuk empat `CHECK` baru. `CHECK` langsung berlaku untuk `INSERT` dan
   `UPDATE`. Jika pemeriksaan data lama terkait sudah `0`, validasi constraint
   berikut agar PostgreSQL mencatat bahwa seluruh baris sudah lolos.

```sql
alter table public.product_variants validate constraint product_variants_nonnegative_values_check;
alter table public.order_items validate constraint order_items_price_qty_check;
alter table public.promo_codes validate constraint promo_codes_nonnegative_usage_check;
alter table public.flash_sales validate constraint flash_sales_valid_period_check;
```

Pesanan lama dengan `order_code` bernilai `NULL` tetap didukung. Checkout
menyimpan snapshot item di `orders.items` untuk tampilan dan pemulihan stok,
serta di `order_items` untuk data seperti HPP dan masa aktif paket.

## Penerapan migrasi 0012

Jalankan [0012_storefront_catalog_accuracy.sql](migrations/0012_storefront_catalog_accuracy.sql)
sebelum menerbitkan frontend. `restocked_at` mulai terisi saat admin menambah
stok melalui aplikasi. Stok awal dan perubahan sebelum migrasi tidak memiliki
catatan restock. Beranda menghitung semua pesanan untuk angka total, dan memakai
pesanan berstatus `done` untuk menyusun daftar Terlaris.
