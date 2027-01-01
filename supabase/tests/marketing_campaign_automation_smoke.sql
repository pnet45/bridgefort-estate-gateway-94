\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create role authenticated;
create role anon;
create role service_role;
create schema auth;
create table auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create table public.crm_automation_campaigns (
  id uuid primary key default gen_random_uuid(),
  campaign_key text not null unique,
  name text not null,
  description text,
  category text,
  enabled boolean not null default false,
  schedule_time text,
  timezone text,
  cooldown_days integer,
  subject text,
  body text,
  audience_rules jsonb not null default '{}'::jsonb,
  last_run_status text,
  last_run_at timestamptz,
  last_run_count integer,
  updated_at timestamptz
);
create table public.marketing_catalogue (
  id uuid primary key default gen_random_uuid(),
  division text not null,
  source_table text not null,
  source_id uuid not null,
  product_type text not null,
  title text not null,
  description text,
  image_url text,
  destination_url text,
  price_amount numeric,
  price_currency text not null default 'NGN',
  is_active boolean not null default false,
  eligibility_reason text,
  cycle_last_used_at timestamptz,
  cycle_number integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(source_table,source_id)
);
\ir ../migrations/20261007082000_add_email_preferences.sql
\ir ../migrations/20270101110000_marketing_campaign_automation.sql
\ir ../migrations/20270101150000_enforce_email_preference_writes.sql

do $$
declare
  first_batch uuid[];
  second_batch uuid[];
  third_batch uuid[];
  run_claim boolean;
  v_count integer;
begin
  if (select count(*) from public.crm_automation_campaigns where campaign_key in ('new_month_greeting','fortnightly_marketing_products') and enabled=false) <> 2 then
    raise exception 'Both new marketing campaigns must be seeded disabled';
  end if;

  insert into public.marketing_catalogue(division,source_table,source_id,product_type,title,is_active)
  select 'homes','test_source',gen_random_uuid(),'estate_land','Test product '||n,true
  from generate_series(1,5) n;

  first_batch := public.claim_marketing_catalogue_items('fortnightly_marketing_products',3);
  if cardinality(first_batch) <> 3 then raise exception 'First product batch must contain exactly three'; end if;

  second_batch := public.claim_marketing_catalogue_items('fortnightly_marketing_products',3);
  if cardinality(second_batch) <> 3 then raise exception 'Second product batch must contain exactly three'; end if;
  select count(*) into v_count from unnest(first_batch) a join unnest(second_batch) b on a=b;
  if v_count <> 1 then raise exception 'Second batch should include the two remaining products and one rotated product; overlap=%',v_count; end if;

  third_batch := public.claim_marketing_catalogue_items('fortnightly_marketing_products',3);
  if cardinality(third_batch) <> 3 then raise exception 'New cycle must also return exactly three products'; end if;
  if (select current_cycle from public.marketing_catalogue_campaign_state where campaign_key='fortnightly_marketing_products') <> 2 then
    raise exception 'Exhausting the first cycle must advance the catalogue to cycle two';
  end if;

  run_claim := public.claim_marketing_campaign_run('new_month_greeting:2027-02','new_month_greeting');
  if not run_claim then raise exception 'First run claim should succeed'; end if;
  if public.claim_marketing_campaign_run('new_month_greeting:2027-02','new_month_greeting') then
    raise exception 'Duplicate run claim must be rejected';
  end if;
  perform public.finish_marketing_campaign_run('new_month_greeting:2027-02','failed',0,'{}'::uuid[],'test retry');
  if not public.claim_marketing_campaign_run('new_month_greeting:2027-02','new_month_greeting') then
    raise exception 'Failed run should be reclaimable for safe retry';
  end if;

  if has_table_privilege('anon','public.marketing_email_suppressions','select')
    or has_table_privilege('authenticated','public.marketing_email_unsubscribe_tokens','select') then
    raise exception 'Marketing suppression and unsubscribe token tables must not be exposed to clients';
  end if;
  if not has_table_privilege('authenticated','public.email_preferences','select')
    or has_table_privilege('authenticated','public.email_preferences','insert')
    or has_table_privilege('authenticated','public.email_preferences','update')
    or has_table_privilege('authenticated','public.email_preferences','delete') then
    raise exception 'Clients must read their own email preferences but only the preference endpoint may write them';
  end if;
end $$;

select 'marketing campaign automation and email preference smoke tests passed' as result;
