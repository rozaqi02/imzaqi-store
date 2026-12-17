-- ============================================================================
-- 0013_wa_pending_replies.sql
-- Antrean balasan otomatis WhatsApp (Fonnte) dengan jeda 30 menit.
-- Setiap chat masuk yang belum dibalas admin disimpan di sini dengan status
-- 'pending'. Jika admin membalas manual sebelum reply_after, status diubah
-- menjadi 'cancelled_admin'. Cron Netlify (tiap 5 menit) mengirim balasan
-- pintar untuk baris yang sudah melewati reply_after dan masih 'pending'.
-- ============================================================================

create table if not exists public.wa_pending_replies (
  phone text primary key,
  sender_name text,
  last_message text not null,
  last_inbox_id text,
  matched_intent text,
  reply_text text not null,
  received_at timestamptz not null default now(),
  reply_after timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'cancelled_admin', 'failed')),
  sent_at timestamptz,
  cancelled_at timestamptz,
  error_message text,
  updated_at timestamptz not null default now()
);

create index if not exists wa_pending_replies_due_idx
  on public.wa_pending_replies (status, reply_after)
  where status = 'pending';

alter table public.wa_pending_replies enable row level security;

drop policy if exists "admin_manage_wa_pending_replies" on public.wa_pending_replies;
create policy "admin_manage_wa_pending_replies"
  on public.wa_pending_replies
  for all
  to authenticated
  using (
    exists (select 1 from public.admin_users au where au.user_id = auth.uid())
  )
  with check (
    exists (select 1 from public.admin_users au where au.user_id = auth.uid())
  );
