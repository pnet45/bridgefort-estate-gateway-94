\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create role anon;
create role authenticated;
create schema auth;
create table public.profiles(id uuid primary key,first_name text,last_name text,email text,phone text);
create table public.bmc_identity_referral_codes(user_id uuid primary key,referral_code text unique,is_active boolean default true);

\ir ../migrations/20270101140000_bmc_signup_sponsor_display.sql

insert into public.profiles(id,first_name,last_name,email,phone) values
 ('00000000-0000-0000-0000-000000000001','Ada','Bridgefort','ada@example.com','08010000001'),
 ('00000000-0000-0000-0000-000000000002','Inactive','Sponsor','inactive@example.com','08010000002');
insert into public.bmc_identity_referral_codes(user_id,referral_code,is_active) values
 ('00000000-0000-0000-0000-000000000001','BMC-ADA-001',true),
 ('00000000-0000-0000-0000-000000000002','BMC-OLD-002',false);

do $$
declare
  found_code text;
  found_name text;
  row_count integer;
begin
  select referral_code,sponsor_name into found_code,found_name
  from public.lookup_bmc_referral_sponsor('bmc-ada-001');
  if found_code<>'BMC-ADA-001' or found_name<>'Ada Bridgefort' then
    raise exception 'Active BMC referral lookup should return canonical code and sponsor display name';
  end if;

  select count(*) into row_count from public.lookup_bmc_referral_sponsor('BMC-OLD-002');
  if row_count<>0 then raise exception 'Inactive BMC referral codes must not reveal sponsor details'; end if;

  select count(*) into row_count from public.lookup_bmc_referral_sponsor('NOT-A-REAL-CODE');
  if row_count<>0 then raise exception 'Unknown BMC referral code should return no sponsor'; end if;

  if not has_function_privilege('anon','public.lookup_bmc_referral_sponsor(text)','execute')
    or not has_function_privilege('authenticated','public.lookup_bmc_referral_sponsor(text)','execute') then
    raise exception 'Public signup and authenticated users must be able to perform the limited sponsor lookup';
  end if;
  if has_table_privilege('anon','public.profiles','select') then
    raise exception 'Anonymous sponsor lookup must not grant direct profile access';
  end if;
end $$;

select 'BMC sponsor lookup smoke tests passed' as result;
