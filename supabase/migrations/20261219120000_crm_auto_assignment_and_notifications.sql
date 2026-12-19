-- Automatic CRM lead routing and assignee email notifications.
-- New leads are routed only when they have no explicit assignee. Existing
-- assignments are preserved; bulk routing is an explicit Global Admin RPC.
begin;

create or replace function private.crm_choose_lead_assignee()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ar.user_id
  from public.admin_roles ar
  join public.profiles p on p.id = ar.user_id
  where ar.role_name in (
    'admin','super_admin','admin_dir','admin_adm','admin_acct',
    'admin_sales','admin_cs','admin_legal','admin_it'
  )
    and (ar.expires_at is null or ar.expires_at > now())
    and (nullif(trim(p.first_name),'') is not null or nullif(trim(p.last_name),'') is not null)
  group by ar.user_id
  order by
    count(*) filter (where false),
    (select count(*) from public.crm_leads l
      where l.assigned_to = ar.user_id and l.status not in ('won','lost')),
    ar.user_id
  limit 1
$$;

create or replace function private.queue_crm_lead_assignment_email(
  _lead_id uuid,
  _assignee_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead public.crm_leads%rowtype;
  v_email text;
  v_name text;
  v_estate text;
  v_subject text;
  v_text text;
  v_html text;
  v_url text := 'https://bridgeforthomes.com/admin-console';
begin
  select * into v_lead from public.crm_leads where id = _lead_id;
  if not found then return; end if;

  select email into v_email from auth.users where id = _assignee_id;
  if coalesce(v_email,'') = '' then
    raise warning 'No email address available for CRM assignee %', _assignee_id;
    return;
  end if;

  select nullif(trim(concat_ws(' ', first_name, last_name)), '')
    into v_name from public.profiles where id = _assignee_id;
  v_name := coalesce(v_name, 'Team member');
  v_estate := coalesce(nullif(v_lead.estate_interest,''), 'Not specified');
  v_subject := 'New CRM lead assigned: ' || coalesce(v_lead.name,'New lead');
  v_text := 'Hello ' || v_name || E'\n\nA CRM lead has been assigned to you.\n\n'
    || 'Name: ' || coalesce(v_lead.name,'Not provided') || E'\n'
    || 'Email: ' || coalesce(v_lead.email,'Not provided') || E'\n'
    || 'Phone: ' || coalesce(v_lead.phone,'Not provided') || E'\n'
    || 'Estate/property interest: ' || v_estate || E'\n'
    || 'Source: ' || coalesce(v_lead.source,'Not specified') || E'\n'
    || 'Priority: ' || coalesce(v_lead.priority,'medium') || E'\n'
    || 'Notes: ' || coalesce(v_lead.notes,'None') || E'\n\n'
    || 'Open the Admin Console to review and follow up: ' || v_url || E'\n\nBridgefort Homes Development Ltd';
  v_html := '<p>Hello ' || replace(replace(replace(v_name,'&','&amp;'),'<','&lt;'),'>','&gt;') || ',</p>'
    || '<p>A CRM lead has been assigned to you.</p><ul>'
    || '<li><strong>Name:</strong> ' || replace(replace(replace(coalesce(v_lead.name,'Not provided'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '</li>'
    || '<li><strong>Email:</strong> ' || replace(replace(replace(coalesce(v_lead.email,'Not provided'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '</li>'
    || '<li><strong>Phone:</strong> ' || replace(replace(replace(coalesce(v_lead.phone,'Not provided'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '</li>'
    || '<li><strong>Estate/property interest:</strong> ' || replace(replace(replace(v_estate,'&','&amp;'),'<','&lt;'),'>','&gt;') || '</li>'
    || '<li><strong>Source:</strong> ' || replace(replace(replace(coalesce(v_lead.source,'Not specified'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '</li>'
    || '<li><strong>Priority:</strong> ' || replace(replace(replace(coalesce(v_lead.priority,'medium'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '</li>'
    || '</ul><p><a href="' || v_url || '">Open the Admin Console</a></p><p>Bridgefort Homes Development Ltd</p>';

  insert into public.email_delivery_events (
    event_key, recipient_email, recipient_user_id, recipient_name, subject,
    provider, sender_email, sender_name, template_key, source_function,
    source_reference, status, attempt_count, retryable, payload, metadata,
    queued_at, updated_at
  ) values (
    'crm-lead-assigned:' || _lead_id::text || ':' || _assignee_id::text,
    v_email, _assignee_id, v_name, v_subject,
    'resend', 'support@bridgeforthomes.com', 'Bridgefort Homes Development Ltd',
    'crm_lead_assignment', 'crm-lead-auto-assignment', _lead_id::text,
    'queued', 0, true,
    jsonb_build_object(
      'from','Bridgefort Homes Development Ltd <support@bridgeforthomes.com>',
      'to',jsonb_build_array(v_email),'subject',v_subject,'text',v_text,'html',v_html
    ),
    jsonb_build_object('lead_id',_lead_id,'assigned_to',_assignee_id),
    now(), now()
  ) on conflict (event_key) do nothing;
end;
$$;

create or replace function private.auto_assign_new_crm_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assignee uuid;
  v_assignee_name text;
begin
  if new.assigned_to is not null then return new; end if;

  perform pg_advisory_xact_lock(hashtext('bridgefort-crm-lead-assignment'));
  v_assignee := private.crm_choose_lead_assignee();
  if v_assignee is null then return new; end if;

  new.assigned_to := v_assignee;
  select nullif(trim(concat_ws(' ', first_name, last_name)), '')
    into v_assignee_name from public.profiles where id = v_assignee;

  return new;
end;
$;

create or replace function private.notify_auto_assigned_crm_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if new.assigned_to is not null and old.assigned_to is null then
    perform private.queue_crm_lead_assignment_email(new.id, new.assigned_to);
  end if;
  return new;
end;
$;

drop trigger if exists crm_auto_assign_new_lead on public.crm_leads;
create trigger crm_auto_assign_new_lead
before insert on public.crm_leads
for each row execute function private.auto_assign_new_crm_lead();

drop trigger if exists crm_notify_auto_assigned_lead on public.crm_leads;
create trigger crm_notify_auto_assigned_lead
after insert on public.crm_leads
for each row execute function private.notify_auto_assigned_crm_lead();

create or replace function public.auto_assign_unassigned_crm_leads()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead record;
  v_assignee uuid;
  v_count integer := 0;
begin
  if auth.uid() is null or not exists (
    select 1 from public.admin_roles ar
    where ar.user_id = auth.uid()
      and ar.role_name = 'super_admin'
      and (ar.expires_at is null or ar.expires_at > now())
  ) then
    raise exception 'Global Admin access required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('bridgefort-crm-lead-assignment'));
  for v_lead in
    select id from public.crm_leads
    where assigned_to is null
    order by created_at asc, id asc
    for update
  loop
    v_assignee := private.crm_choose_lead_assignee();
    exit when v_assignee is null;
    update public.crm_leads set assigned_to = v_assignee, updated_at = now()
      where id = v_lead.id and assigned_to is null;
    if found then
      perform private.queue_crm_lead_assignment_email(v_lead.id, v_assignee);
      v_count := v_count + 1;
    end if;
  end loop;
  return jsonb_build_object('assigned_count', v_count);
end;
$$;

revoke all on function private.crm_choose_lead_assignee() from public, anon, authenticated;
revoke all on function private.queue_crm_lead_assignment_email(uuid,uuid) from public, anon, authenticated;
revoke all on function private.auto_assign_new_crm_lead() from public, anon, authenticated;
revoke all on function private.notify_auto_assigned_crm_lead() from public, anon, authenticated;
revoke all on function public.auto_assign_unassigned_crm_leads() from public, anon;
grant execute on function public.auto_assign_unassigned_crm_leads() to authenticated;

commit;
