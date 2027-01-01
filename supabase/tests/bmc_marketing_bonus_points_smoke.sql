\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create role authenticated;
create role anon;
create role service_role;
create schema auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table auth.users(id uuid primary key,email text);
create or replace function public.user_has_permission(_user_id uuid,_permission text)
returns boolean language sql stable as $$
  select _user_id='00000000-0000-0000-0000-000000000099'::uuid and _permission in ('admin:manage_bmc_partners','admin:all')
$$;
create table public.profiles(id uuid primary key,first_name text,last_name text);
create table public.bmc_identity_referral_codes(user_id uuid primary key,referral_code text,is_active boolean default true);
create table public.bmc_partner_divisions(id uuid primary key default gen_random_uuid(),user_id uuid,division text,application_status text);
create table public.bmc_identity_kyc(user_id uuid primary key,status text not null);
create table public.marketing_catalogue(
 id uuid primary key default gen_random_uuid(),division text,product_type text,title text,description text,
 image_url text,destination_url text,is_active boolean default true,updated_at timestamptz default now()
);
create table public.bmc_division_referral_attributions(
 id uuid primary key default gen_random_uuid(),referrer_user_id uuid,referred_user_id uuid,source_type text
);

\ir ../migrations/20270101120000_bmc_marketing_bonus_points.sql

insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','partner@example.com'),
 ('00000000-0000-0000-0000-000000000099','admin@example.com'),
 ('00000000-0000-0000-0000-000000000002','other@example.com');
insert into public.profiles(id,first_name,last_name) values
 ('00000000-0000-0000-0000-000000000001','BMC','Partner');
insert into public.bmc_identity_referral_codes(user_id,referral_code,is_active) values
 ('00000000-0000-0000-0000-000000000001','BMC-TEST-001',true),
 ('00000000-0000-0000-0000-000000000002','BMC-TEST-002',true);
insert into public.bmc_identity_kyc(user_id,status) values
 ('00000000-0000-0000-0000-000000000001','VERIFIED'),
 ('00000000-0000-0000-0000-000000000002','VERIFIED');
insert into public.bmc_partner_divisions(user_id,division,application_status) values
 ('00000000-0000-0000-0000-000000000001','homes','approved'),
 ('00000000-0000-0000-0000-000000000002','homes','approved');
insert into public.marketing_catalogue(division,product_type,title,is_active)
values('homes','estate_land','Approved Estate Campaign',true);
insert into public.bmc_division_referral_attributions(referrer_user_id,referred_user_id,source_type)
values('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','signup');

do $$
declare
  v_product_id uuid;
  v_submission_id uuid;
  points integer;
  naira numeric(12,2);
  referral_count bigint;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  select product_id into v_product_id from public.get_bmc_shareable_marketing_products();
  if v_product_id is null then raise exception 'Approved BMC should see approved division materials'; end if;
  v_submission_id := public.submit_bmc_marketing_share(v_product_id,'facebook','https://www.facebook.com/example/posts/12345');
  select points_balance,naira_value into points,naira from public.get_my_bmc_bonus_points_summary();
  if points<>0 or naira<>0 then raise exception 'Unverified share must not earn points'; end if;
  select public.get_my_bmc_recruitment_referral_count() into referral_count;
  if referral_count<>1 then raise exception 'Direct BMC referral count should be one'; end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',true);
  if (select count(*) from public.admin_list_bmc_marketing_share_submissions() where submission_id=v_submission_id)<>1 then
    raise exception 'Authorized BMC manager should see the pending share';
  end if;
  if public.admin_review_bmc_marketing_share_submission(v_submission_id,'approved','Verified public post')<>1 then
    raise exception 'Approved share should credit exactly one point';
  end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  select points_balance,naira_value into points,naira from public.get_my_bmc_bonus_points_summary();
  if points<>1 or naira<>0.25 then raise exception 'One verified share must equal 1 point and NGN 0.25'; end if;

  begin
    perform public.submit_bmc_marketing_share(v_product_id,'instagram','https://www.facebook.com/example/posts/12345');
    raise exception 'Duplicate public post URL unexpectedly accepted';
  exception when others then
    if sqlerrm='Duplicate public post URL unexpectedly accepted' then raise; end if;
  end;

  begin
    perform public.admin_review_bmc_marketing_share_submission(v_submission_id,'approved','Repeat approval');
    raise exception 'BMC partner unexpectedly received review authority';
  exception when others then
    if sqlerrm='BMC partner unexpectedly received review authority' then raise; end if;
  end;
end $$;

select 'BMC marketing bonus points smoke tests passed' as result;
