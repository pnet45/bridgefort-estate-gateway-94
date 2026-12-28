-- Customer document visibility is granted only to completed email issuances.
-- A bare document row defaults to pending and is not visible to customers.
alter table public.transaction_documents
  alter column status set default 'pending';

alter table public.transaction_documents
  drop constraint if exists transaction_documents_status_check;

alter table public.transaction_documents
  add constraint transaction_documents_status_check
  check (status in ('pending', 'sent', 'failed'));

drop policy if exists transaction_documents_customer_select on public.transaction_documents;
create policy transaction_documents_customer_select
on public.transaction_documents
for select to authenticated
using (
  user_id = (select auth.uid())
  and status = 'sent'
);

-- Storage remains private. A customer can read only the exact object path
-- referenced by their own successfully issued (sent) document record.
drop policy if exists transaction_documents_customer_storage_select on storage.objects;
create policy transaction_documents_customer_storage_select
on storage.objects
for select to authenticated
using (
  bucket_id = 'transaction-documents'
  and exists (
    select 1
    from public.transaction_documents td
    where td.storage_path = storage.objects.name
      and td.user_id = (select auth.uid())
      and td.status = 'sent'
  )
);
