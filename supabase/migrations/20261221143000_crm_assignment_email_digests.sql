-- Batch CRM assignment notifications by staff member to conserve provider quota.
-- Only leads explicitly added to the pending ledger by a new-lead trigger or
-- a new bulk-assignment operation are eligible; existing history is not backfilled.
begin;

create table if not exists private.crm_lead_notification_batch_items (
  lead_id uuid primary key references public.crm_leads(id) on delete cascade,
  assigned_to uuid not null references auth.users(id) on delete cascade,
  email_event_id uuid not null references public.email_delivery_events(id) on delete cascade,
  batched_at timestamptz not null default now()
);
revoke all on private.crm_lead_notification_batch_items from public, anon, authenticated;

create table if not exists private.crm_lead_notification_pending (
  lead_id uuid primary key references public.crm_leads(id) on delete cascade,
  assigned_to uuid not null references auth.users(id) on delete cascade,
  queued_at timestamptz not null default now()
);
revoke all on private.crm_lead_notification_pending from public, anon, authenticated;

-- New lead assignment triggers no longer enqueue one email per lead. The periodic
-- retry worker calls the digest RPC, which groups all pending leads by assignee.
create or replace function private.notify_auto_assigned_crm_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.assigned_to is not null then
    insert into private.crm_lead_notification_pending(lead_id,assigned_to)
    values (new.id,new.assigned_to)
    on conflict (lead_id) do nothing;
  end if;
  return new;
end;
$function$;

create or replace function public.queue_crm_lead_assignment_digests()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_staff record;
  v_event_id uuid;
  v_email text;
  v_name text;
  v_subject text;
  v_text text;
  v_html text;
  v_lead_ids uuid[];
  v_lead_count integer;
  v_queued integer := 0;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('bridgefort-crm-assignment-digests'));
  for v_staff in
    select distinct pn.assigned_to as user_id
    from private.crm_lead_notification_pending pn
    where not exists (
      select 1 from private.crm_lead_notification_batch_items bi where bi.lead_id = pn.lead_id
    )
    order by pn.assigned_to
  loop
    select u.email,
      coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), 'Team member')
    into v_email, v_name
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.id = v_staff.user_id;

    if coalesce(v_email, '') = '' then
      continue;
    end if;

    select array_agg(l.id order by l.created_at, l.id),
      count(*),
      string_agg(
        'Lead: ' || coalesce(l.name,'Not provided') || E'\n'
        || 'Email: ' || coalesce(l.email,'Not provided') || E'\n'
        || 'Phone: ' || coalesce(l.phone,'Not provided') || E'\n'
        || 'Estate/property interest: ' || coalesce(nullif(l.estate_interest,''),'Not specified') || E'\n'
        || 'Source: ' || coalesce(l.source,'Not specified') || E'\n'
        || 'Priority: ' || coalesce(l.priority,'medium') || E'\n'
        || 'Notes: ' || coalesce(l.notes,'None'),
        E'\n\n------------------------------\n\n' order by l.created_at, l.id
      ),
      string_agg(
        '<article style="padding:16px;margin:0 0 12px;border:1px solid #ddd6e7;border-radius:12px">'
        || '<h3 style="margin:0 0 8px">' || replace(replace(replace(coalesce(l.name,'Not provided'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '</h3>'
        || '<p><b>Email:</b> ' || replace(replace(replace(coalesce(l.email,'Not provided'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '<br>'
        || '<b>Phone:</b> ' || replace(replace(replace(coalesce(l.phone,'Not provided'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '<br>'
        || '<b>Estate/property:</b> ' || replace(replace(replace(coalesce(nullif(l.estate_interest,''),'Not specified'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '<br>'
        || '<b>Source:</b> ' || replace(replace(replace(coalesce(l.source,'Not specified'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '<br>'
        || '<b>Priority:</b> ' || replace(replace(replace(coalesce(l.priority,'medium'),'&','&amp;'),'<','&lt;'),'>','&gt;') || '<br>'
        || '<b>Notes:</b> ' || replace(replace(replace(coalesce(l.notes,'None'),'&','&amp;'),'<','&lt;'),'>','&gt;')
        || '</p></article>',
        '' order by l.created_at, l.id
      )
    into v_lead_ids, v_lead_count, v_text, v_html
    from public.crm_lead_notification_pending pn
    join public.crm_leads l on l.id = pn.lead_id
    where pn.assigned_to = v_staff.user_id
      and not exists (
        select 1 from private.crm_lead_notification_batch_items bi where bi.lead_id = l.id
      );

    if coalesce(v_lead_count,0) = 0 then continue; end if;

    v_subject := format('Bridgefort CRM: %s new lead%s assigned to you',
      v_lead_count, case when v_lead_count = 1 then '' else 's' end);

    insert into public.email_delivery_events (
      event_key, recipient_email, recipient_user_id, recipient_name, subject,
      provider, sender_email, sender_name, template_key, source_function,
      source_reference, status, attempt_count, retryable, payload, metadata,
      queued_at, updated_at
    ) values (
      'crm-lead-assigned-digest:' || v_staff.user_id::text || ':' || md5(array_to_string(v_lead_ids, ',')),
      v_email, v_staff.user_id, v_name, v_subject,
      'resend', 'support@bridgeforthomes.com', 'Bridgefort Homes Development Ltd',
      'crm_lead_assignment_digest', 'crm-lead-assignment-digest', v_staff.user_id::text,
      'queued', 0, true,
      jsonb_build_object(
        'from','Bridgefort Homes Development Ltd <support@bridgeforthomes.com>',
        'to',jsonb_build_array(v_email),
        'subject',v_subject,
        'text','Hello ' || v_name || E'\n\nYou have ' || v_lead_count || ' newly assigned CRM lead(s):\n\n' || v_text || E'\n\nReview them in the Bridgefort Admin Console: https://bridgeforthomes.com/admin-console',
        'html','<div style="font-family:Arial,sans-serif;color:#241b30;max-width:680px;margin:auto"><h2>Hello ' || replace(replace(replace(v_name,'&','&amp;'),'<','&lt;'),'>','&gt;') || '</h2><p>You have <strong>' || v_lead_count || '</strong> newly assigned CRM lead(s).</p>' || v_html || '<p><a href="https://bridgeforthomes.com/admin-console">Open the Bridgefort Admin Console</a></p><p>Bridgefort Homes Development Ltd</p></div>'
      ),
      jsonb_build_object('assigned_to',v_staff.user_id,'lead_ids',to_jsonb(v_lead_ids),'lead_count',v_lead_count,'digest',true),
      now(), now()
    )
    on conflict (event_key) do nothing
    returning id into v_event_id;

    if v_event_id is null then
      select id into v_event_id from public.email_delivery_events
      where event_key = 'crm-lead-assigned-digest:' || v_staff.user_id::text || ':' || md5(array_to_string(v_lead_ids, ','));
    end if;

    if v_event_id is not null then
      insert into private.crm_lead_notification_batch_items(lead_id,assigned_to,email_event_id)
      select unnest(v_lead_ids), v_staff.user_id, v_event_id
      on conflict (lead_id) do nothing;
      v_queued := v_queued + 1;
    end if;
  end loop;

  return jsonb_build_object('digests_queued',v_queued);
end;
$function$;


-- Bulk assignment leaves the notification to the digest worker so all leads
-- assigned to the same person in one operation are represented in one email.
create or replace function public.auto_assign_unassigned_crm_leads()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_lead record;
  v_assignee uuid;
  v_count integer := 0;
begin
  if auth.uid() is null or not public.is_global_admin(auth.uid()) then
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
      insert into private.crm_lead_notification_pending(lead_id,assigned_to)
      values (v_lead.id,v_assignee)
      on conflict (lead_id) do nothing;
      v_count := v_count + 1;
    end if;
  end loop;
  return jsonb_build_object('assigned_count', v_count);
end;
$function$;

revoke all on function public.auto_assign_unassigned_crm_leads() from public, anon;
grant execute on function public.auto_assign_unassigned_crm_leads() to authenticated;

revoke all on function public.queue_crm_lead_assignment_digests() from public, anon, authenticated;
grant execute on function public.queue_crm_lead_assignment_digests() to service_role;

commit;
