\set ON_ERROR_STOP on
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
insert into public.profiles(id) values ('11111111-1111-4111-8111-111111111111');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

-- Trigger-backed activity capture records admin changes without storing field values.
insert into public.crm_leads(name,email,created_at) values
  ('Zulu','z@example.com',now()-interval '1 day'),
  ('Alpha','a@example.com',now()-interval '2 days');
do $$
begin
  if (select count(*) from public.admin_activity_logs where entity_type='crm_leads') < 2 then
    raise exception 'Admin insert activity was not captured';
  end if;
end $$;

update public.admin_activity_log_settings set enabled=false where id=true;
update public.crm_leads set status='contacted' where name='Alpha';
do $$
begin
  if (select count(*) from public.admin_activity_logs where entity_type='crm_leads') <> 2 then
    raise exception 'Activity logging pause did not suppress trigger logging';
  end if;
end $$;
update public.admin_activity_log_settings set enabled=true where id=true;
update public.crm_leads set status='qualified' where name='Alpha';
do $$
begin
  if (select count(*) from public.admin_activity_logs where entity_type='crm_leads') <> 3 then
    raise exception 'Activity logging resume did not restore trigger logging';
  end if;
end $$;

-- Allowlisted sorting is applied before pagination.
do $$
declare payload jsonb;
begin
  payload := public.get_crm_lead_page(null,null,null,false,null,null,false,1,10,'name','asc');
  if payload->'rows'->0->>'name' <> 'Alpha' then
    raise exception 'Name ascending sort failed: %', payload->'rows';
  end if;
  payload := public.get_crm_lead_page(null,null,null,false,null,null,false,1,10,'created_at','desc');
  if payload->'rows'->0->>'name' <> 'Alpha' then
    raise exception 'Date descending sort failed: %', payload->'rows';
  end if;
end $$;

-- Trash retention purges only rows older than 30 days.
insert into public.admin_emails(folder,trashed_at) values ('trash',now()-interval '31 days');
insert into public.email_logs(recipient_email,subject,body,folder,trashed_at)
values ('a@example.com','Old mail','Body','trash',now()-interval '31 days');
insert into public.contact_messages(name,email,message,folder,trashed_at)
values ('A','a@example.com','Old enquiry','trash',now()-interval '31 days');
select private.purge_admin_email_trash();
do $$
begin
  if exists(select 1 from public.admin_emails where folder='trash') then raise exception 'Old admin email not purged'; end if;
  if exists(select 1 from public.email_logs where folder='trash') then raise exception 'Old sent email not purged'; end if;
  if exists(select 1 from public.contact_messages where folder='trash') then raise exception 'Old contact email not purged'; end if;
  if not exists(select 1 from cron.job where jobname='bridgefort-email-trash-retention') then raise exception 'Trash retention cron job missing'; end if;
end $$;

select 'admin-console-upgrade-tests-passed' as result;
