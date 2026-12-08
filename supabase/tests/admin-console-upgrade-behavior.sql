\set ON_ERROR_STOP on
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
insert into public.profiles(id) values ('11111111-1111-4111-8111-111111111111');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);

-- Trigger-backed activity capture records admin changes without storing field values.
insert into public.crm_leads(name,email,created_at) values
  ('Zulu','z@example.com',now()-interval '1 day'),
  ('Alpha','a@example.com',now()-interval '2 days');
do $test$
begin
  if (select count(*) from public.admin_activity_logs where entity_type='crm_leads') < 2 then
    raise exception 'Admin insert activity was not captured';
  end if;
end $test$;

update public.admin_activity_log_settings set enabled=false where id=true;
update public.crm_leads set status='contacted' where name='Alpha';
do $test$
begin
  if (select count(*) from public.admin_activity_logs where entity_type='crm_leads') <> 2 then
    raise exception 'Activity logging pause did not suppress trigger logging';
  end if;
end $test$;
update public.admin_activity_log_settings set enabled=true where id=true;
update public.crm_leads set status='qualified' where name='Alpha';
do $test$
begin
  if (select count(*) from public.admin_activity_logs where entity_type='crm_leads') <> 3 then
    raise exception 'Activity logging resume did not restore trigger logging';
  end if;
  if (select count(*) from public.admin_activity_logs where entity_type='admin_activity_log_settings') <> 2 then
    raise exception 'Activity logging pause/resume actions were not audited';
  end if;
end $test$;

-- Allowlisted sorting is applied before pagination.
do $test$
declare payload jsonb;
begin
  payload := public.get_crm_lead_page(null,null,null,false,null,null,false,1,10,'name','asc');
  if payload->'rows'->0->>'name' <> 'Alpha' then
    raise exception 'Name ascending sort failed: %', payload->'rows';
  end if;
  payload := public.get_crm_lead_page(null,null,null,false,null,null,false,1,10,'created_at','desc');
  if payload->'rows'->0->>'name' <> 'Zulu' then
    raise exception 'Date descending sort failed: %', payload->'rows';
  end if;
  payload := public.get_crm_lead_page(null,null,null,false,null,null,false,1,10,'email','asc');
  if payload->'rows'->0->>'name' <> 'Alpha' then
    raise exception 'Email ascending sort failed: %', payload->'rows';
  end if;
end $test$;

-- Mail deletion is a folder update, and only the folder/response columns are writable.
do $test$
begin
  if not has_column_privilege('authenticated','public.email_logs','folder','UPDATE')
     or has_column_privilege('authenticated','public.email_logs','body','UPDATE') then
    raise exception 'Email log update grants are not restricted to folder metadata';
  end if;
  if not has_column_privilege('authenticated','public.contact_messages','folder','UPDATE')
     or has_column_privilege('authenticated','public.contact_messages','message','UPDATE') then
    raise exception 'Contact message update grants are not restricted to folder metadata';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='email_logs' and policyname='admins_update_email_log_folder') then
    raise exception 'Email log trash policy is missing';
  end if;
  if not exists(select 1 from pg_policies where schemaname='public' and tablename='contact_messages' and policyname='email_center_update_contact_messages') then
    raise exception 'Contact message trash policy is missing';
  end if;
end $test$;

-- Trash retention purges only rows older than 30 days; recently trashed rows remain recoverable.
insert into public.admin_emails(folder,trashed_at) values ('trash',now()-interval '31 days');
insert into public.admin_emails(folder,trashed_at) values ('trash',now());
insert into public.email_logs(recipient_email,subject,body,folder,trashed_at)
values ('a@example.com','Old mail','Body','trash',now()-interval '31 days'),
       ('b@example.com','Recent mail','Body','trash',now());
insert into public.contact_messages(name,email,message,folder,trashed_at)
values ('A','a@example.com','Old enquiry','trash',now()-interval '31 days'),
       ('B','b@example.com','Recent enquiry','trash',now());
select private.purge_admin_email_trash();
do $test$
begin
  if exists(select 1 from public.admin_emails where folder='trash' and trashed_at < now()-interval '30 days') then raise exception 'Old admin email not purged'; end if;
  if exists(select 1 from public.email_logs where folder='trash' and trashed_at < now()-interval '30 days') then raise exception 'Old sent email not purged'; end if;
  if exists(select 1 from public.contact_messages where folder='trash' and trashed_at < now()-interval '30 days') then raise exception 'Old contact email not purged'; end if;
  if (select count(*) from public.admin_emails where folder='trash') <> 1 then raise exception 'Recent admin email should remain in Trash'; end if;
  if (select count(*) from public.email_logs where folder='trash') <> 1 then raise exception 'Recent sent email should remain in Trash'; end if;
  if (select count(*) from public.contact_messages where folder='trash') <> 1 then raise exception 'Recent contact email should remain in Trash'; end if;
  if not exists(select 1 from cron.job where jobname='bridgefort-email-trash-retention') then raise exception 'Trash retention cron job missing'; end if;
end $test$;

select 'admin-console-upgrade-tests-passed' as result;
