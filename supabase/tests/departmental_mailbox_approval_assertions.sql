-- Structural regression assertions for individually approved mailbox access.
-- Run after applying migrations in a disposable PostgreSQL database.
\set ON_ERROR_STOP on

do $$
declare
  access_definition text;
  assignment_definition text;
  special_ceiling_definition text;
  role_ceiling_definition text;
  mailbox_list_definition text;
  trigger_exists boolean;
  update_policy_qual text;
  update_policy_check text;
begin
  select pg_get_functiondef('public.user_mailbox_access(uuid,text,text)'::regprocedure)
    into access_definition;

  if access_definition ilike '%has_role%admin_dir%'
     or access_definition ilike '%admin:all%' then
    raise exception 'Administrative role or broad permission must not bypass individual mailbox assignment';
  end if;

  if access_definition not ilike '%service_role%' then
    raise exception 'Trusted service-role OAuth callback must be able to validate the requesting user''s direct assignment';
  end if;

  if access_definition not ilike '%admin_mailboxes%'
     or access_definition not ilike '%status = ''active''%'
     or access_definition not ilike '%role_default_mailboxes%' then
    raise exception 'Mailbox access must require an active direct assignment within the department matrix';
  end if;

  if access_definition not ilike '%not exists (%'
     or access_definition not ilike '%or exists (%' then
    raise exception 'Department matrix must be checked as a limit on direct assignments, not as an access grant';
  end if;

  select pg_get_functiondef('public.get_available_mailboxes(uuid)'::regprocedure)
    into mailbox_list_definition;

  if mailbox_list_definition ilike '%admin:all%'
     or mailbox_list_definition not ilike '%user_mailbox_access%'
     or mailbox_list_definition not ilike '%am.user_id = _user_id%' then
    raise exception 'Mailbox picker must show only the target user''s active, individually approved assignments';
  end if;

  select pg_get_functiondef(
    'public.enforce_departmental_mailbox_assignment_limit()'::regprocedure
  ) into assignment_definition;

  if assignment_definition not ilike '%role_default_mailboxes%'
     or assignment_definition not ilike '%outside the approved departmental mailbox matrix%' then
    raise exception 'Active departmental assignments must be limited by the department matrix';
  end if;

  select pg_get_functiondef(
    'public.enforce_special_role_mailbox_ceiling()'::regprocedure
  ) into special_ceiling_definition;

  if special_ceiling_definition not ilike '%when ''admin'' then 5%'
     or special_ceiling_definition not ilike '%when ''admin_dir'' then 12%'
     or special_ceiling_definition not ilike '%pg_advisory_xact_lock%'
     or special_ceiling_definition not ilike '%active_assignments >= mailbox_ceiling%' then
    raise exception 'Special role mailbox ceilings or concurrency protection are missing';
  end if;

  select pg_get_functiondef(
    'public.enforce_special_role_ceiling_on_role_change()'::regprocedure
  ) into role_ceiling_definition;

  if role_ceiling_definition not ilike '%active_assignments > mailbox_ceiling%'
     or role_ceiling_definition not ilike '%pg_advisory_xact_lock%' then
    raise exception 'Special role grants must validate existing mailbox assignments';
  end if;

  if not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='admin_mailboxes'
      and t.tgname='enforce_special_role_mailbox_ceiling'
      and not t.tgisinternal
  ) or not exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid=t.tgrelid
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='admin_roles'
      and t.tgname='enforce_special_role_ceiling_on_role_change'
      and not t.tgisinternal
  ) then
    raise exception 'Special role mailbox ceiling triggers are missing';
  end if;

  select exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'admin_mailboxes'
      and t.tgname = 'enforce_departmental_mailbox_assignment_limit'
      and not t.tgisinternal
  ) into trigger_exists;

  if not trigger_exists then
    raise exception 'Departmental mailbox assignment guard trigger is missing';
  end if;

  select qual, with_check
    into update_policy_qual, update_policy_check
  from pg_policies
  where schemaname = 'public'
    and tablename = 'admin_mailboxes'
    and policyname = 'admin_mailboxes_update_authorized';


  if update_policy_qual is null
     or update_policy_check is null
     or update_policy_qual ilike '%auth.uid() = user_id%'
     or update_policy_check ilike '%auth.uid() = user_id%' then
    raise exception 'Users must not be able to modify their own mailbox approvals';
  end if;
end;
$$;
