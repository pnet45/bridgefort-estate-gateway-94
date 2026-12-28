-- Allow customers to view only the transaction documents issued for their own orders.
-- Storage access is scoped to the exact object paths referenced by their own document rows.
drop policy if exists transaction_documents_customer_select on public.transaction_documents;
create policy transaction_documents_customer_select
on public.transaction_documents
for select to authenticated
using (user_id = (select auth.uid()));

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
