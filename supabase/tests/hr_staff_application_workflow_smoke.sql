\set ON_ERROR_STOP on
create extension if not exists pgcrypto;
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create schema storage;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create or replace function public.is_global_admin(_user_id uuid)
returns boolean language sql stable as $$
  select _user_id='00000000-0000-0000-0000-000000000099'::uuid
$$;
create table auth.users(id uuid primary key,email text);
create table public.hr_staff_directory(
 id uuid primary key default gen_random_uuid(),user_id uuid unique,employee_code text unique,
 first_name text not null,last_name text not null,email text,phone text,
 department text not null default 'Administration',job_title text not null,role_name text,
 emergency_contact_name text,emergency_contact_phone text,emergency_contact_relationship text,
 employment_status text not null default 'active',created_by uuid,created_at timestamptz not null default now(),updated_at timestamptz default now()
);
create table public.roles(name text primary key);
create table public.admin_roles(id uuid primary key default gen_random_uuid(),user_id uuid not null,role_name text not null,granted_by uuid,granted_at timestamptz not null default now(),expires_at timestamptz,unique(user_id,role_name));
create table public.email_delivery_events(
 id uuid primary key default gen_random_uuid(),event_key text not null unique,recipient_email text not null,
 recipient_user_id uuid,recipient_name text,subject text,provider text,sender_email text,sender_name text,
 template_key text,source_function text,source_reference text,status text,attempt_count integer,retryable boolean,
 payload jsonb,metadata jsonb,queued_at timestamptz,updated_at timestamptz
);
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;

\ir ../migrations/20270101130000_hr_staff_application_workflow.sql

insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','newstaff1@example.com'),
 ('00000000-0000-0000-0000-000000000002','newstaff2@example.com'),
 ('00000000-0000-0000-0000-000000000003','existingstaff@example.com'),
 ('00000000-0000-0000-0000-000000000099','globaladmin@example.com');
insert into public.roles(name) values('admin_it');
insert into public.admin_roles(user_id,role_name,granted_by,expires_at)
values('00000000-0000-0000-0000-000000000002','admin_it','00000000-0000-0000-0000-000000000099',now()-interval '1 day');
insert into public.hr_staff_directory(user_id,employee_code,first_name,last_name,email,department,job_title,created_by)
values('00000000-0000-0000-0000-000000000003','BFH-EXIST-003','Existing','Staff','existingstaff@example.com','Sales','Sales Executive','00000000-0000-0000-0000-000000000099');

insert into public.hr_staff_applications(id,applicant_name,email,phone,position_applied,employment_preference,application_data)
values
 ('10000000-0000-0000-0000-000000000001','New Staff One','newstaff1@example.com','08010000001','IT Support Officer','full_time',
  '{"first_name":"New","last_name":"Staff One","emergency_contact":{"name":"Emergency One","phone":"08020000001","relationship":"Sibling"}}'),
 ('10000000-0000-0000-0000-000000000002','New Staff Two','newstaff2@example.com','08010000002','Accountant','full_time',
  '{"first_name":"New","last_name":"Staff Two"}'),
 ('10000000-0000-0000-0000-000000000003','Existing Staff','existingstaff@example.com','08010000003','Sales Executive','full_time',
  '{"first_name":"Existing","last_name":"Staff"}'),
 ('10000000-0000-0000-0000-000000000004','Rejected Applicant','reject@example.com','08010000004','Driver','contract','{}');

do $$
declare
  staff_id uuid;
  staff_count integer;
  role_count integer;
  event_count integer;
  i integer;
  allowed boolean;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',true);

  staff_id := public.admin_review_hr_staff_application(
    '10000000-0000-0000-0000-000000000001','approved','Approved after interview','Information Technology','IT Support Officer','BFH-IT-001',null
  );
  if staff_id is null then raise exception 'Approval should create a staff directory row'; end if;
  select count(*) into staff_count from public.hr_staff_directory where id=staff_id and employee_code='BFH-IT-001' and employment_status='probation';
  if staff_count<>1 then raise exception 'Approved applicant should be created as a probationary staff record'; end if;
  select count(*) into role_count from public.admin_roles where user_id='00000000-0000-0000-0000-000000000001';
  if role_count<>0 then raise exception 'Employment approval must not automatically grant admin access'; end if;

  perform public.admin_review_hr_staff_application(
    '10000000-0000-0000-0000-000000000002','approved','Approved with explicit role','Finance','Accountant','BFH-FIN-002','admin_it',true
  );
  select count(*) into role_count from public.admin_roles where user_id='00000000-0000-0000-0000-000000000002' and role_name='admin_it';
  if role_count<>1 then raise exception 'Explicit Global Admin role assignment should be recorded'; end if;
  if (select expires_at from public.admin_roles where user_id='00000000-0000-0000-0000-000000000002' and role_name='admin_it') is not null then
    raise exception 'An explicitly re-granted expired admin role must be reactivated';
  end if;

  perform public.admin_review_hr_staff_application(
    '10000000-0000-0000-0000-000000000004','rejected','Position requirements not met',null,null,null,null
  );

  perform public.admin_review_hr_staff_application(
    '10000000-0000-0000-0000-000000000003','approved','Existing employee record linked','Sales','Sales Executive','BFH-EXIST-003',null
  );
  select count(*) into staff_count from public.hr_staff_directory where email='existingstaff@example.com';
  if staff_count<>1 then raise exception 'Existing staff record must not be duplicated'; end if;
  if (select department from public.hr_staff_directory where email='existingstaff@example.com')<>'Sales' then
    raise exception 'Existing staff record must not be overwritten during application approval';
  end if;

  select count(*) into event_count from public.email_delivery_events where event_key like 'hr_staff_application_decision:%';
  if event_count<>4 then raise exception 'Approval/rejection decision emails should be queued for all reviewed applications'; end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  begin
    perform public.admin_review_hr_staff_application('10000000-0000-0000-0000-000000000001','approved','Repeat', 'IT','IT Support','BFH-IT-001',null);
    raise exception 'Non-Global Admin unexpectedly reviewed an application';
  exception when others then
    if sqlerrm='Non-Global Admin unexpectedly reviewed an application' then raise; end if;
  end;

  for i in 1..5 loop
    allowed := public.claim_hr_staff_application_rate_limit(repeat('a',64));
    if not allowed then raise exception 'First five applications from one IP should be permitted'; end if;
  end loop;
  allowed := public.claim_hr_staff_application_rate_limit(repeat('a',64));
  if allowed then raise exception 'Sixth application from one IP in 24 hours should be rate limited'; end if;

  if has_table_privilege('anon','public.hr_staff_applications','select')
    or has_table_privilege('anon','public.hr_staff_application_documents','select')
    or has_table_privilege('authenticated','public.hr_staff_application_documents','insert') then
    raise exception 'Staff application records and documents must remain private and write-protected';
  end if;
  if (select public from storage.buckets where id='staff-applications') is distinct from false then
    raise exception 'Staff application storage bucket must be private';
  end if;
end $$;

select 'HR staff application workflow smoke tests passed' as result;
