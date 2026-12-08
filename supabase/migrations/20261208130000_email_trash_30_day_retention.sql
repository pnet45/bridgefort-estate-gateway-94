-- Retain Bridgefort Email Center trash for 30 days, then permanently purge.
alter table public.admin_emails
  add column if not exists trashed_at timestamptz;
update public.admin_emails
set trashed_at = coalesce(updated_at, created_at)
where folder = 'trash' and trashed_at is null;

alter table public.email_logs
  add column if not exists folder text not null default 'sent',
  add column if not exists trashed_at timestamptz;
alter table public.contact_messages
  add column if not exists folder text not null default 'inbox',
  add column if not exists trashed_at timestamptz;

alter table public.email_logs
  drop constraint if exists email_logs_folder_check;
alter table public.email_logs
  add constraint email_logs_folder_check check (folder in ('sent','archive','trash'));
alter table public.contact_messages
  drop constraint if exists contact_messages_folder_check;
alter table public.contact_messages
  add constraint contact_messages_folder_check check (folder in ('inbox','archive','trash'));

update public.email_logs
set trashed_at = coalesce(sent_at, created_at)
where folder = 'trash' and trashed_at is null;
update public.contact_messages
set trashed_at = created_at
where folder = 'trash' and trashed_at is null;

drop policy if exists admins_update_email_log_folder on public.email_logs;
create policy admins_update_email_log_folder
on public.email_logs for update to authenticated
using (public.admin_has_permission('admin:view_email_center'))
with check (public.admin_has_permission('admin:view_email_center'));

drop policy if exists email_center_update_contact_messages on public.contact_messages;
create policy email_center_update_contact_messages
on public.contact_messages for update to authenticated
using (public.admin_has_permission('admin:view_email_center'))
with check (public.admin_has_permission('admin:view_email_center'));

-- Keep existing contact-message update policy; restrict new column writes to the folder fields
-- plus the existing response workflow fields.
revoke update on public.email_logs from authenticated;
grant update (folder, trashed_at) on public.email_logs to authenticated;
revoke update on public.contact_messages from authenticated;
grant update (folder, trashed_at, responded, responded_at, responded_by) on public.contact_messages to authenticated;

create index if not exists admin_emails_trash_retention_idx
  on public.admin_emails (trashed_at) where folder = 'trash';
create index if not exists email_logs_trash_retention_idx
  on public.email_logs (trashed_at) where folder = 'trash';
create index if not exists contact_messages_trash_retention_idx
  on public.contact_messages (trashed_at) where folder = 'trash';

create or replace function private.purge_admin_email_trash()
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
  removed_count bigint := 0;
  affected bigint := 0;
begin
  delete from public.admin_emails
  where folder = 'trash' and trashed_at < now() - interval '30 days';
  get diagnostics affected = row_count;
  removed_count := removed_count + affected;

  delete from public.email_logs
  where folder = 'trash' and trashed_at < now() - interval '30 days';
  get diagnostics affected = row_count;
  removed_count := removed_count + affected;

  delete from public.contact_messages
  where folder = 'trash' and trashed_at < now() - interval '30 days';
  get diagnostics affected = row_count;
  removed_count := removed_count + affected;

  return removed_count;
end;
$$;
revoke all on function private.purge_admin_email_trash() from public, anon, authenticated;

do $$
declare existing_job bigint;
begin
  select jobid into existing_job from cron.job where jobname = 'bridgefort-email-trash-retention';
  if existing_job is not null then
    perform cron.unschedule(existing_job);
  end if;
  perform cron.schedule(
    'bridgefort-email-trash-retention',
    '17 2 * * *',
    $job$select private.purge_admin_email_trash();$job$
  );
end $$;
