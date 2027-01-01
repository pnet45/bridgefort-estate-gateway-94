-- Private Group Applicant Information workflow. Existing staff directory rows are preserved.
create table if not exists public.hr_staff_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_name text not null,
  email text not null,
  phone text not null,
  position_applied text not null,
  employment_preference text not null,
  availability_date date,
  application_data jsonb not null default '{}'::jsonb check(jsonb_typeof(application_data)='object'),
  status text not null default 'pending_review'
    check(status in ('pending_review','approved','rejected','withdrawn')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  assigned_department text,
  assigned_job_title text,
  employee_code text,
  created_staff_id uuid references public.hr_staff_directory(id) on delete set null,
  assigned_admin_role text,
  submitted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint hr_staff_applications_email_check check(email=lower(btrim(email)) and position('@' in email)>1)
);
create index if not exists hr_staff_applications_status_date_idx on public.hr_staff_applications(status,submitted_at desc);
create index if not exists hr_staff_applications_email_idx on public.hr_staff_applications(email);
create unique index if not exists hr_staff_applications_pending_email_position_uidx
  on public.hr_staff_applications(lower(email),lower(position_applied)) where status='pending_review';

create table if not exists public.hr_staff_application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.hr_staff_applications(id) on delete cascade,
  document_type text not null check(document_type in ('resume','certificate','identity','other')),
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null,
  size_bytes bigint not null check(size_bytes>0 and size_bytes<=10485760),
  uploaded_at timestamptz not null default now()
);
create index if not exists hr_staff_application_documents_app_idx on public.hr_staff_application_documents(application_id);

create table if not exists public.hr_staff_application_audit (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.hr_staff_applications(id) on delete cascade,
  event_type text not null check(event_type in ('submitted','approved','rejected')),
  previous_status text,
  new_status text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  review_note text,
  created_at timestamptz not null default now()
);
create index if not exists hr_staff_application_audit_app_idx on public.hr_staff_application_audit(application_id,created_at desc);

create table if not exists public.hr_staff_application_rate_limits (
  ip_hash text primary key check(ip_hash ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.hr_staff_applications enable row level security;
alter table public.hr_staff_application_documents enable row level security;
alter table public.hr_staff_application_audit enable row level security;
alter table public.hr_staff_application_rate_limits enable row level security;
revoke all on public.hr_staff_applications from anon,authenticated;
revoke all on public.hr_staff_application_documents from anon,authenticated;
revoke all on public.hr_staff_application_audit from anon,authenticated;
revoke all on public.hr_staff_application_rate_limits from anon,authenticated;
grant select on public.hr_staff_applications,public.hr_staff_application_documents,public.hr_staff_application_audit to authenticated;
grant all on public.hr_staff_applications,public.hr_staff_application_documents,public.hr_staff_application_audit,public.hr_staff_application_rate_limits to service_role;

create policy hr_staff_applications_global_admin_read on public.hr_staff_applications
  for select to authenticated using(public.is_global_admin((select auth.uid())));
create policy hr_staff_application_documents_global_admin_read on public.hr_staff_application_documents
  for select to authenticated using(public.is_global_admin((select auth.uid())));
create policy hr_staff_application_audit_global_admin_read on public.hr_staff_application_audit
  for select to authenticated using(public.is_global_admin((select auth.uid())));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('staff-applications','staff-applications',false,10485760,array[
  'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg','image/png'
])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists staff_application_documents_global_admin_read on storage.objects;
create policy staff_application_documents_global_admin_read on storage.objects
  for select to authenticated using(
    bucket_id='staff-applications' and public.is_global_admin((select auth.uid()))
  );

create or replace function public.claim_hr_staff_application_rate_limit(_ip_hash text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  if _ip_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  insert into public.hr_staff_application_rate_limits(ip_hash,window_started_at,attempt_count,updated_at)
  values(_ip_hash,now(),1,now())
  on conflict(ip_hash) do update set
    window_started_at=case when public.hr_staff_application_rate_limits.window_started_at < now()-interval '24 hours' then now() else public.hr_staff_application_rate_limits.window_started_at end,
    attempt_count=case when public.hr_staff_application_rate_limits.window_started_at < now()-interval '24 hours' then 1 else public.hr_staff_application_rate_limits.attempt_count+1 end,
    updated_at=now()
  returning attempt_count into v_count;
  return v_count<=5;
end;
$$;
revoke all on function public.claim_hr_staff_application_rate_limit(text) from public,anon,authenticated;
grant execute on function public.claim_hr_staff_application_rate_limit(text) to service_role;

create or replace function public.admin_review_hr_staff_application(
  _application_id uuid,
  _decision text,
  _review_note text default null,
  _department text default null,
  _job_title text default null,
  _employee_code text default null,
  _admin_role_name text default null,
  _confirm_admin_role boolean default false
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_application public.hr_staff_applications;
  v_staff_id uuid;
  v_user_id uuid;
  v_staff_code text;
  v_existing_user_id uuid;
  v_subject text;
  v_html text;
  v_text text;
  v_role text;
  v_now timestamptz := now();
begin
  if v_actor is null or not public.is_global_admin(v_actor) then
    raise exception 'Only Global Admin can review staff applications';
  end if;
  if _decision not in ('approved','rejected') then raise exception 'Invalid staff application decision'; end if;
  if _decision='rejected' and length(btrim(coalesce(_review_note,'')))<5 then
    raise exception 'A review reason is required when rejecting an application';
  end if;
  select * into v_application from public.hr_staff_applications where id=_application_id for update;
  if not found then raise exception 'Staff application not found'; end if;
  if v_application.status<>'pending_review' then raise exception 'This application has already been reviewed'; end if;

  if _decision='approved' then
    if length(btrim(coalesce(_department,'')))<2 or length(btrim(coalesce(_job_title,'')))<2 then
      raise exception 'Department and job title are required for approval';
    end if;
    select id into v_user_id from auth.users where lower(email)=lower(v_application.email) limit 1;
    select id,employee_code,user_id into v_staff_id,v_staff_code,v_existing_user_id from public.hr_staff_directory
      where (v_user_id is not null and user_id=v_user_id) or lower(coalesce(email,''))=lower(v_application.email)
      order by created_at asc limit 1;
    if v_staff_id is not null and v_existing_user_id is not null and v_user_id is not null and v_existing_user_id<>v_user_id then
      raise exception 'An existing staff record uses this email but is linked to a different login account. Resolve the HR record before approval';
    end if;
    if v_staff_id is not null and v_existing_user_id is null and v_user_id is not null then
      update public.hr_staff_directory set user_id=v_user_id where id=v_staff_id and user_id is null;
    end if;
    if v_staff_id is not null and v_staff_code is null then
      if length(btrim(coalesce(_employee_code,'')))<2 then raise exception 'A staff ID is required when the existing staff record has no ID'; end if;
      if exists(select 1 from public.hr_staff_directory where employee_code=btrim(_employee_code) and id<>v_staff_id) then
        raise exception 'This staff ID is already in use';
      end if;
      update public.hr_staff_directory set employee_code=btrim(_employee_code) where id=v_staff_id and employee_code is null;
      v_staff_code:=btrim(_employee_code);
    end if;
    if v_staff_id is null then
      if length(btrim(coalesce(_employee_code,'')))<2 then raise exception 'A staff ID is required for a new staff record'; end if;
      if exists(select 1 from public.hr_staff_directory where employee_code=btrim(_employee_code)) then
        raise exception 'This staff ID is already in use';
      end if;
      v_staff_code:=btrim(_employee_code);
      insert into public.hr_staff_directory(
        user_id,employee_code,first_name,last_name,email,phone,department,job_title,
        emergency_contact_name,emergency_contact_phone,emergency_contact_relationship,
        employment_status,created_by
      ) values(
        v_user_id,btrim(_employee_code),
        coalesce(nullif(v_application.application_data->>'first_name',''),split_part(v_application.applicant_name,' ',1)),
        coalesce(nullif(v_application.application_data->>'last_name',''),nullif(regexp_replace(v_application.applicant_name,'^\S+\s*',''),'')),
        v_application.email,v_application.phone,btrim(_department),btrim(_job_title),
        v_application.application_data#>>'{emergency_contact,name}',
        v_application.application_data#>>'{emergency_contact,phone}',
        v_application.application_data#>>'{emergency_contact,relationship}',
        'probation',v_actor
      ) returning id into v_staff_id;
    end if;
    if _admin_role_name is not null then
      if _confirm_admin_role is not true then
        raise exception 'Explicit confirmation is required before granting administrator access';
      end if;
      if v_user_id is null then raise exception 'An existing Bridgefort login account is required before assigning an admin role'; end if;
      v_role:=btrim(_admin_role_name);
      if v_role not in ('admin','admin_adm','admin_acct','admin_sales','admin_cs','admin_legal','admin_it','admin_dir','associate','manager','team_leader','super_admin') then
        raise exception 'Unsupported administrator role';
      end if;
      if not exists(select 1 from public.roles where name=v_role) then raise exception 'The selected administrator role is not configured'; end if;
      if v_role='super_admin' and not public.is_global_admin(v_actor) then raise exception 'Super Admin assignment is restricted'; end if;
      if not exists(select 1 from public.admin_roles where user_id=v_user_id and role_name=v_role and (expires_at is null or expires_at>now())) then
        insert into public.admin_roles(user_id,role_name,granted_by)
        values(v_user_id,v_role,v_actor)
        on conflict(user_id,role_name) do update
          set granted_by=excluded.granted_by,granted_at=now(),expires_at=null;
      end if;
    end if;
  end if;

  update public.hr_staff_applications set
    status=_decision,review_note=nullif(btrim(_review_note),''),reviewed_by=v_actor,reviewed_at=v_now,
    assigned_department=case when _decision='approved' then btrim(_department) else null end,
    assigned_job_title=case when _decision='approved' then btrim(_job_title) else null end,
    employee_code=case when _decision='approved' then v_staff_code else null end,
    created_staff_id=case when _decision='approved' then v_staff_id else null end,
    assigned_admin_role=case when _decision='approved' then _admin_role_name else null end,
    updated_at=v_now
  where id=_application_id;

  insert into public.hr_staff_application_audit(application_id,event_type,previous_status,new_status,actor_user_id,review_note)
  values(_application_id,_decision,'pending_review',_decision,v_actor,nullif(btrim(_review_note),''));

  v_subject:=case when _decision='approved' then 'Your Bridgefort staff application has been approved' else 'Update on your Bridgefort staff application' end;
  v_html:='<div style="font-family:Arial,sans-serif;color:#2b2330;max-width:640px;margin:auto;padding:28px;border:1px solid #eadcf6;border-radius:14px"><h2 style="color:#5b2a86">Bridgefort Homes Development Ltd.</h2><p>Dear '||replace(replace(replace(coalesce(v_application.application_data->>'first_name',v_application.applicant_name),'&','&amp;'),'<','&lt;'),'>','&gt;')||',</p>'||
    case when _decision='approved' then
      '<p>We are pleased to inform you that your staff application has been approved.</p><p><strong>Staff ID:</strong> '||btrim(v_staff_code)||'<br/><strong>Department:</strong> '||btrim(_department)||'<br/><strong>Job title:</strong> '||btrim(_job_title)||'</p><p>Our HR team will provide the next onboarding instructions.</p>'
    else '<p>Thank you for applying to join Bridgefort. After reviewing your application, we are unable to proceed at this time.</p><p>Review note: '||replace(replace(replace(coalesce(_review_note,'Please contact HR for further information.'),'&','&amp;'),'<','&lt;'),'>','&gt;')||'</p>' end||
    '<p style="color:#a47a20;font-weight:bold">Bringing your dreams home.</p><p>Regards,<br/>Human Resources<br/>Bridgefort Homes Development Ltd.</p></div>';
  v_text:='Dear '||v_application.applicant_name||E'\n\n'||case when _decision='approved' then
    'Your staff application has been approved. Staff ID: '||btrim(v_staff_code)||'. Department: '||btrim(_department)||'. Job title: '||btrim(_job_title)||'.'
    else 'Thank you for applying. We are unable to proceed at this time. '||coalesce(_review_note,'Please contact HR.') end||E'\n\nBridgefort Homes Development Ltd.';
  insert into public.email_delivery_events(
    event_key,recipient_email,recipient_name,subject,provider,sender_email,sender_name,template_key,
    source_function,source_reference,status,attempt_count,retryable,payload,metadata,queued_at,updated_at
  ) values(
    'hr_staff_application_decision:'||_application_id||':'||_decision,
    v_application.email,v_application.applicant_name,v_subject,'resend','info@bridgeforthomes.com',
    'Bridgefort Human Resources','hr_staff_application_decision','admin_review_hr_staff_application',
    _application_id::text,'queued',0,true,
    jsonb_build_object('from','Bridgefort Human Resources <info@bridgeforthomes.com>','to',jsonb_build_array(v_application.email),'subject',v_subject,'html',v_html,'text',v_text),
    jsonb_build_object('application_id',_application_id,'decision',_decision),v_now,v_now
  ) on conflict(event_key) do nothing;
  return v_staff_id;
end;
$$;
revoke all on function public.admin_review_hr_staff_application(uuid,text,text,text,text,text,text,boolean) from public,anon;
grant execute on function public.admin_review_hr_staff_application(uuid,text,text,text,text,text,text,boolean) to authenticated;
