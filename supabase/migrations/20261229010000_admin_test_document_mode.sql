-- Isolated test-only document delivery. Never creates or references a purchase order.
create table if not exists public.test_transaction_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  document_type text not null check (document_type in ('contract_of_sale','survey_plan','plot_demarcation','deed_of_assignment')),
  storage_path text not null unique,
  file_name text not null,
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now(),
  provider_message_id text,
  created_at timestamptz not null default now()
);
create index if not exists test_transaction_documents_user_idx
  on public.test_transaction_documents(user_id, sent_at desc);
alter table public.test_transaction_documents enable row level security;
drop policy if exists test_transaction_documents_customer_select on public.test_transaction_documents;
create policy test_transaction_documents_customer_select
on public.test_transaction_documents for select to authenticated
using (user_id = (select auth.uid()) and status = 'sent');
grant select on public.test_transaction_documents to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('test-transaction-documents','test-transaction-documents',false,10485760,array['application/pdf'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf'];

drop policy if exists test_transaction_documents_admin_insert on storage.objects;
create policy test_transaction_documents_admin_insert on storage.objects
for insert to authenticated
with check (bucket_id='test-transaction-documents' and
  (public.user_has_permission((select auth.uid()),'admin:manage_documentation')
   or public.user_has_permission((select auth.uid()),'admin:all')));
drop policy if exists test_transaction_documents_admin_select on storage.objects;
create policy test_transaction_documents_admin_select on storage.objects
for select to authenticated
using (bucket_id='test-transaction-documents' and
  (public.user_has_permission((select auth.uid()),'admin:view_documentation')
   or public.user_has_permission((select auth.uid()),'admin:manage_documentation')
   or public.user_has_permission((select auth.uid()),'admin:all')));
drop policy if exists test_transaction_documents_customer_storage_select on storage.objects;
create policy test_transaction_documents_customer_storage_select on storage.objects
for select to authenticated
using (bucket_id='test-transaction-documents' and exists (
  select 1 from public.test_transaction_documents td
  where td.storage_path=storage.objects.name
    and td.user_id=(select auth.uid()) and td.status='sent'
));
