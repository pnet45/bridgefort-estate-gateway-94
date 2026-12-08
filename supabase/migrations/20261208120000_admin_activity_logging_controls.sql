-- Central administrative activity capture with a Global Admin pause/resume control.
create table if not exists public.admin_activity_log_settings (
  id boolean primary key default true check (id = true),
  enabled boolean not null default true,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
insert into public.admin_activity_log_settings (id, enabled)
values (true, true)
on conflict (id) do nothing;

alter table public.admin_activity_log_settings enable row level security;
drop policy if exists admin_activity_log_settings_read on public.admin_activity_log_settings;
create policy admin_activity_log_settings_read
on public.admin_activity_log_settings for select to authenticated
using (auth.uid() is not null);
drop policy if exists admin_activity_log_settings_manage on public.admin_activity_log_settings;
create policy admin_activity_log_settings_manage
on public.admin_activity_log_settings for update to authenticated
using (public.is_global_admin(auth.uid()))
with check (public.is_global_admin(auth.uid()));
revoke all on public.admin_activity_log_settings from anon;
grant select on public.admin_activity_log_settings to authenticated;
grant update (enabled, updated_by, updated_at) on public.admin_activity_log_settings to authenticated;

create schema if not exists private;
-- Preserve existing private-schema usage grants; only the new functions are revoked below.

create or replace function private.log_activity_logging_setting_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $activity$
declare actor_id uuid := auth.uid();
begin
  if actor_id is not null and old.enabled is distinct from new.enabled then
    insert into public.admin_activity_logs (
      admin_id, action_type, action_description, entity_type, entity_id, metadata
    ) values (
      actor_id,
      case when new.enabled then 'activity_logging_enabled' else 'activity_logging_disabled' end,
      case when new.enabled then 'Enabled administrative activity logging' else 'Disabled administrative activity logging' end,
      'admin_activity_log_settings',
      'true',
      jsonb_build_object('enabled', new.enabled)
    );
  end if;
  return new;
end;
$activity$;
revoke all on function private.log_activity_logging_setting_change() from public, anon, authenticated;
drop trigger if exists log_activity_logging_setting_change on public.admin_activity_log_settings;
create trigger log_activity_logging_setting_change
after update of enabled on public.admin_activity_log_settings
for each row execute function private.log_activity_logging_setting_change();


create or replace function private.capture_admin_table_activity()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $$
declare
  actor_id uuid := auth.uid();
  enabled_now boolean := true;
  before_row jsonb := '{}'::jsonb;
  after_row jsonb := '{}'::jsonb;
  changed_fields text[] := array[]::text[];
  record_id text;
  operation_name text := lower(tg_op);
begin
  if actor_id is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if not (
    public.is_global_admin(actor_id)
    or public.admin_has_permission('admin:view_dashboard')
    or public.admin_has_permission('admin:view_crm')
    or public.admin_has_permission('admin:view_email_center')
    or public.admin_has_permission('admin:manage_mailboxes')
    or public.admin_has_permission('admin:manage_permissions')
    or public.admin_has_permission('admin:view_users')
    or public.admin_has_permission('admin:view_properties')
    or public.admin_has_permission('admin:view_content')
    or public.admin_has_permission('admin:view_cms')
    or public.admin_has_permission('admin:view_approvals')
    or public.admin_has_permission('admin:view_travels')
    or public.admin_has_permission('admin:view_other_payments')
    or public.admin_has_permission('admin:view_analytics')
    or public.admin_has_permission('admin:view_mlm_funnel')
    or public.admin_has_permission('admin:all')
    or public.admin_has_permission('mailbox:write')
  ) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  select coalesce(s.enabled, true) into enabled_now
  from public.admin_activity_log_settings s
  where s.id = true;
  if not coalesce(enabled_now, true) then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op <> 'INSERT' then before_row := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then after_row := to_jsonb(new); end if;
  record_id := coalesce(after_row->>'id', before_row->>'id', after_row->>'user_id', before_row->>'user_id',
                        after_row->>'email', before_row->>'email', after_row->>'payment_reference', before_row->>'payment_reference');

  if tg_op = 'INSERT' then
    select coalesce(array_agg(k order by k), array[]::text[]) into changed_fields
    from jsonb_object_keys(after_row) as keys(k);
  elsif tg_op = 'DELETE' then
    select coalesce(array_agg(k order by k), array[]::text[]) into changed_fields
    from jsonb_object_keys(before_row) as keys(k);
  else
    select coalesce(array_agg(k order by k), array[]::text[]) into changed_fields
    from jsonb_object_keys(before_row || after_row) as keys(k)
    where before_row->k is distinct from after_row->k;
  end if;

  insert into public.admin_activity_logs (
    admin_id, action_type, action_description, entity_type, entity_id, metadata
  ) values (
    actor_id,
    'admin_' || operation_name,
    initcap(operation_name) || ' action on ' || tg_table_name,
    tg_table_name,
    record_id,
    jsonb_build_object('table', tg_table_name, 'operation', operation_name, 'changed_fields', changed_fields)
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function private.capture_admin_table_activity() from public, anon, authenticated;

do $$
declare
  target_table text;
  targets text[] := array[
    'admin_calendar_events','admin_chat_messages','admin_departments','admin_emails',
    'admin_menu_visibility','admin_notes','admin_notices','admin_roles','admin_permissions',
    'admin_shared_files','admin_tasks','admin_mailboxes','admin_role_mailbox_access',
    'email_logs','contact_messages','crm_leads','crm_follow_ups','crm_lead_activities',
    'crm_activities','crm_automation_campaigns','pending_admin_requests',
    'applications','bh_property_sales','bh_subscriptions','bmc_agreement_acceptances',
    'bmc_division_commissions','bmc_division_referral_attributions','bmc_division_referral_codes',
    'bmc_identity_kyc','bmc_partner_divisions','client_allocations','content_items','profiles','users','user_roles','roles','permissions','estate',
    'estate_doc_pricing','estate_documentation_payments','estate_other_payments','estate_subscriptions','bh_subscription_payments',
    'documentation_types','email_campaigns','email_delivery_events','email_templates','gallery_media_items',
    'hero_slides','hidden_properties','hr_daily_reports','hr_job_descriptions','hr_staff_directory',
    'hr_tasks','inspection_bookings','listings','mlm_commissions','mlm_packages','orders',
    'payment_requests','payments','payment_transactions','posts','property_reviews','transaction_document_templates',
    'transaction_documents','training_events','training_registrations','travel_bookings',
    'withdrawal_requests','notifications'
  ];
begin
  foreach target_table in array targets loop
    if to_regclass(format('public.%I', target_table)) is not null then
      execute format('drop trigger if exists audit_admin_changes on public.%I', target_table);
      execute format(
        'create trigger audit_admin_changes after insert or update or delete on public.%I for each row execute function private.capture_admin_table_activity()',
        target_table
      );
    end if;
  end loop;
end $$;
