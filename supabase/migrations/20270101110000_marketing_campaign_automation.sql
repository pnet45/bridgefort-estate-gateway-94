-- Idempotent monthly and fortnightly marketing campaigns on the existing CRM runner.
-- Campaigns are seeded disabled. Enabling them remains an explicit admin action.
create table if not exists public.marketing_campaign_runs (
  run_key text primary key,
  campaign_key text not null,
  status text not null default 'running'
    check (status in ('running','queued','completed','completed_with_errors','failed')),
  lock_until timestamptz,
  recipient_count integer not null default 0,
  product_ids uuid[] not null default '{}'::uuid[],
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists marketing_campaign_runs_campaign_idx
  on public.marketing_campaign_runs(campaign_key,created_at desc);
alter table public.marketing_campaign_runs enable row level security;
revoke all on public.marketing_campaign_runs from anon,authenticated;
grant all on public.marketing_campaign_runs to service_role;

create table if not exists public.marketing_catalogue_campaign_state (
  campaign_key text primary key,
  current_cycle integer not null default 1 check(current_cycle > 0),
  updated_at timestamptz not null default now()
);
alter table public.marketing_catalogue_campaign_state enable row level security;
revoke all on public.marketing_catalogue_campaign_state from anon,authenticated;
grant all on public.marketing_catalogue_campaign_state to service_role;

create table if not exists public.marketing_email_suppressions (
  email text primary key,
  reason text not null default 'unsubscribe',
  source text not null default 'marketing_email',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint marketing_email_suppressions_email_check check(email = lower(btrim(email)) and position('@' in email) > 1)
);
alter table public.marketing_email_suppressions enable row level security;
revoke all on public.marketing_email_suppressions from anon,authenticated;
grant all on public.marketing_email_suppressions to service_role;

create table if not exists public.marketing_email_unsubscribe_tokens (
  token_hash text primary key,
  email text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  revoked_at timestamptz,
  constraint marketing_email_unsubscribe_tokens_email_check check(email = lower(btrim(email)) and position('@' in email) > 1)
);
alter table public.marketing_email_unsubscribe_tokens enable row level security;
revoke all on public.marketing_email_unsubscribe_tokens from anon,authenticated;
grant all on public.marketing_email_unsubscribe_tokens to service_role;

create or replace function public.claim_marketing_campaign_run(p_run_key text,p_campaign_key text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare affected integer := 0;
begin
  if coalesce(length(btrim(p_run_key)),0) < 8 or coalesce(length(btrim(p_campaign_key)),0) < 3 then
    raise exception 'Invalid marketing campaign run key';
  end if;
  insert into public.marketing_campaign_runs(run_key,campaign_key,status,lock_until,updated_at)
  values(p_run_key,p_campaign_key,'running',now()+interval '30 minutes',now())
  on conflict(run_key) do nothing;
  if found then return true; end if;
  update public.marketing_campaign_runs
     set status='running',lock_until=now()+interval '30 minutes',error_message=null,updated_at=now()
   where run_key=p_run_key
     and (status in ('failed','completed_with_errors') or (status='running' and lock_until < now()));
  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;
revoke all on function public.claim_marketing_campaign_run(text,text) from public,anon,authenticated;
grant execute on function public.claim_marketing_campaign_run(text,text) to service_role;

create or replace function public.finish_marketing_campaign_run(
  p_run_key text,p_status text,p_recipient_count integer default 0,p_product_ids uuid[] default '{}'::uuid[],p_error text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_status not in ('queued','completed','completed_with_errors','failed') then
    raise exception 'Invalid marketing campaign run status';
  end if;
  update public.marketing_campaign_runs
     set status=p_status,lock_until=null,recipient_count=greatest(0,coalesce(p_recipient_count,0)),
         product_ids=coalesce(p_product_ids,'{}'::uuid[]),error_message=left(p_error,2000),updated_at=now()
   where run_key=p_run_key;
end;
$$;
revoke all on function public.finish_marketing_campaign_run(text,text,integer,uuid[],text) from public,anon,authenticated;
grant execute on function public.finish_marketing_campaign_run(text,text,integer,uuid[],text) to service_role;

-- Claim three products atomically. Unused items in the current cycle are preferred.
-- If fewer than three remain, the batch is completed with random previously-used
-- items; the next run then starts a fresh cycle. New products naturally join the
-- current cycle because their cycle_number is lower than the current cycle.
create or replace function public.claim_marketing_catalogue_items(p_campaign_key text,p_limit integer default 3)
returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_cycle integer;
  v_active integer;
  v_unused integer;
  v_ids uuid[];
begin
  if coalesce(length(btrim(p_campaign_key)),0) < 3 or p_limit <> 3 then
    raise exception 'Marketing campaign must claim exactly three products';
  end if;
  perform pg_advisory_xact_lock(hashtext('marketing-catalogue:' || p_campaign_key));
  insert into public.marketing_catalogue_campaign_state(campaign_key,current_cycle)
    values(p_campaign_key,1) on conflict(campaign_key) do nothing;
  select current_cycle into v_cycle
    from public.marketing_catalogue_campaign_state where campaign_key=p_campaign_key for update;
  select count(*) into v_active from public.marketing_catalogue where is_active=true;
  if v_active < 3 then return '{}'::uuid[]; end if;
  select count(*) into v_unused from public.marketing_catalogue
   where is_active=true and (cycle_number < v_cycle or (cycle_number=v_cycle and cycle_last_used_at is null));
  if v_unused = 0 then
    v_cycle := v_cycle + 1;
    update public.marketing_catalogue_campaign_state
       set current_cycle=v_cycle,updated_at=now() where campaign_key=p_campaign_key;
  end if;
  select array_agg(id) into v_ids from (
    select id from public.marketing_catalogue
     where is_active=true
     order by
       case when cycle_number < v_cycle or (cycle_number=v_cycle and cycle_last_used_at is null) then 0 else 1 end,
       case when cycle_number < v_cycle or (cycle_number=v_cycle and cycle_last_used_at is null) then updated_at end asc,
       random()
     limit 3
  ) chosen;
  update public.marketing_catalogue
     set cycle_number=v_cycle,cycle_last_used_at=now(),updated_at=now()
   where id=any(coalesce(v_ids,'{}'::uuid[]));
  return coalesce(v_ids,'{}'::uuid[]);
end;
$$;
revoke all on function public.claim_marketing_catalogue_items(text,integer) from public,anon,authenticated;
grant execute on function public.claim_marketing_catalogue_items(text,integer) to service_role;

insert into public.crm_automation_campaigns(
  campaign_key,name,description,category,enabled,schedule_time,timezone,cooldown_days,
  subject,body,audience_rules,last_run_status
) values (
  'new_month_greeting','Monthly New Month Greeting',
  'A branded New Month message sent on the first day of February through December at 6:00am Africa/Lagos.',
  'monthly',false,'06:00','Africa/Lagos',28,
  'Welcome to {{month_name}} | Bridgefort Homes',
  '<p>Happy New Month, {{name}}!</p><p>May this new month bring fresh opportunities, progress and positive results. Thank you for being part of the Bridgefort family. We look forward to serving you across Homes, Travels and Agrovest.</p><p>Bringing your dreams home.</p>',
  jsonb_build_object('include_registered_users',true,'include_clients',true,'include_admins',true,'include_crm_leads',true,'include_active_newsletter_subscribers',true,'respect_marketing_opt_out',true,'send_day',1,'start_month',2,'end_month',12,'send_hour',6),
  'ready_disabled_pending_admin_configuration'
),(
  'fortnightly_marketing_products','Fortnightly Three-Product Marketing',
  'Every 14 days at 9:00am Africa/Lagos, promote exactly three eligible products from the unified Homes, Travels and Agrovest catalogue.',
  'marketing',false,'09:00','Africa/Lagos',14,
  'Three opportunities to explore from Bridgefort | {{date}}',
  '<p>Explore this selection of Bridgefort opportunities across our business divisions.</p>',
  jsonb_build_object('include_registered_users',true,'include_clients',true,'include_admins',true,'include_crm_leads',true,'include_active_newsletter_subscribers',true,'respect_marketing_opt_out',true,'interval_days',14,'anchor_date','2027-01-01','send_hour',9,'products_per_email',3,'require_exactly_three',true),
  'ready_disabled_pending_catalogue_and_opt_out_verification'
)
on conflict(campaign_key) do nothing;
