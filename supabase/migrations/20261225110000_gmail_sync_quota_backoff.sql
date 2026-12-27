-- Persist Gmail API quota cooldowns and prevent overlapping syncs per
-- owner / Google identity. This migration also retires the
-- obsolete unscoped two-minute cron job; the active mailbox-aware scheduler
-- remains the only scheduled sync entry point.

create table if not exists bridgefort_private.gmail_sync_throttle (
  mailbox_id uuid references public.admin_mailboxes(id) on delete set null,
  google_account_email text not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  cooldown_until timestamptz,
  lock_until timestamptz,
  rate_limit_count integer not null default 0,
  last_rate_limited_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (owner_user_id, google_account_email)
);

revoke all on bridgefort_private.gmail_sync_throttle from public, anon, authenticated;
grant usage on schema bridgefort_private to service_role;
grant select, insert, update, delete on bridgefort_private.gmail_sync_throttle to service_role;

create or replace function public.acquire_gmail_sync_lock(
  p_mailbox_id uuid,
  p_google_account_email text,
  p_owner_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_acquired boolean := false;
  v_google_email text := lower(btrim(coalesce(p_google_account_email, '')));
begin
  if v_google_email = '' or p_mailbox_id is null or p_owner_user_id is null then
    return false;
  end if;

  if not exists (
    select 1
    from public.admin_mailboxes m
    join public.gmail_oauth_tokens t
      on t.mailbox_id = m.id
     and lower(t.email) = lower(m.mailbox_email)
     and lower(t.google_account_email) = v_google_email
     and t.is_active = true
    where m.id = p_mailbox_id
      and m.user_id = p_owner_user_id
      and lower(m.mailbox_provider) = 'gmail'
      and m.status = 'active'
  ) then
    return false;
  end if;

  insert into bridgefort_private.gmail_sync_throttle (
    mailbox_id, google_account_email, owner_user_id, lock_until, updated_at
  )
  values (
    p_mailbox_id, v_google_email, p_owner_user_id, now() + interval '10 minutes', now()
  )
  on conflict (owner_user_id, google_account_email) do update
    set mailbox_id = excluded.mailbox_id,
        lock_until = now() + interval '10 minutes',
        updated_at = now()
    where coalesce(bridgefort_private.gmail_sync_throttle.cooldown_until, '-infinity'::timestamptz) <= now()
      and coalesce(bridgefort_private.gmail_sync_throttle.lock_until, '-infinity'::timestamptz) <= now()
  returning true into v_acquired;

  return coalesce(v_acquired, false);
end;
$function$;

create or replace function public.release_gmail_sync_lock(
  p_mailbox_id uuid,
  p_google_account_email text,
  p_owner_user_id uuid
)
returns void
language sql
security definer
set search_path = ''
as $function$
  update bridgefort_private.gmail_sync_throttle
     set lock_until = null, updated_at = now()
   where mailbox_id = p_mailbox_id
     and lower(google_account_email) = lower(btrim(p_google_account_email))
     and owner_user_id = p_owner_user_id;
$function$;

create or replace function public.record_gmail_sync_rate_limit(
  p_mailbox_id uuid,
  p_google_account_email text,
  p_owner_user_id uuid,
  p_retry_after timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_until timestamptz := greatest(
    coalesce(p_retry_after, now() + interval '15 minutes'),
    now() + interval '30 seconds'
  );
begin
  if p_mailbox_id is null or p_owner_user_id is null
     or nullif(btrim(p_google_account_email), '') is null then
    raise exception 'A complete Gmail identity scope is required';
  end if;

  insert into bridgefort_private.gmail_sync_throttle (
    mailbox_id, google_account_email, owner_user_id,
    cooldown_until, lock_until, rate_limit_count, last_rate_limited_at, updated_at
  )
  values (
    p_mailbox_id, lower(btrim(p_google_account_email)), p_owner_user_id,
    v_until, null, 1, now(), now()
  )
  on conflict (owner_user_id, google_account_email) do update
    set mailbox_id = excluded.mailbox_id,
        cooldown_until = greatest(
          coalesce(bridgefort_private.gmail_sync_throttle.cooldown_until, '-infinity'::timestamptz),
          excluded.cooldown_until
        ),
        rate_limit_count = bridgefort_private.gmail_sync_throttle.rate_limit_count + 1,
        last_rate_limited_at = now(),
        updated_at = now()
    where bridgefort_private.gmail_sync_throttle.owner_user_id = excluded.owner_user_id
  returning cooldown_until into v_until;

  return v_until;
end;
$function$;

create or replace function public.get_gmail_sync_cooldown(
  p_owner_user_id uuid,
  p_google_account_email text
)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $function$
  select nullif(
    greatest(
      coalesce(throttle.cooldown_until, '-infinity'::timestamptz),
      coalesce(throttle.lock_until, '-infinity'::timestamptz)
    ),
    '-infinity'::timestamptz
  )
  from bridgefort_private.gmail_sync_throttle throttle
  where throttle.owner_user_id = p_owner_user_id
    and lower(throttle.google_account_email) = lower(btrim(p_google_account_email))
  limit 1;
$function$;

revoke all on function public.get_gmail_sync_cooldown(uuid, text) from public, anon, authenticated;
grant execute on function public.get_gmail_sync_cooldown(uuid, text) to service_role;

revoke all on function public.acquire_gmail_sync_lock(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.release_gmail_sync_lock(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.record_gmail_sync_rate_limit(uuid, text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.acquire_gmail_sync_lock(uuid, text, uuid) to service_role;
grant execute on function public.release_gmail_sync_lock(uuid, text, uuid) to service_role;
grant execute on function public.record_gmail_sync_rate_limit(uuid, text, uuid, timestamptz) to service_role;

comment on table bridgefort_private.gmail_sync_throttle is
  'Service-role-only Gmail sync cooldown and lock state, scoped to an owner and exact Google identity.';

-- Replace the scheduler so identities in cooldown or already being synced are
-- not queued on every two-minute tick.
create or replace function bridgefort_private.schedule_active_gmail_mailbox_syncs()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cron_token text;
  v_gateway_key text;
  v_mailbox record;
  v_queued integer := 0;
begin
  select
    max(ds.decrypted_secret) filter (where ds.name = 'gmail_sync_service_role_key'),
    max(ds.decrypted_secret) filter (where ds.name = 'gmail_sync_gateway_api_key')
    into v_cron_token, v_gateway_key
    from vault.decrypted_secrets ds
   where ds.name in ('gmail_sync_service_role_key', 'gmail_sync_gateway_api_key');

  if coalesce(v_cron_token, '') = '' then
    raise exception 'gmail_sync_service_role_key is missing from Supabase Vault';
  end if;
  if coalesce(v_gateway_key, '') = '' then
    raise exception 'gmail_sync_gateway_api_key is missing from Supabase Vault';
  end if;

  for v_mailbox in
    select distinct on (m.user_id, lower(m.mailbox_email), lower(t.google_account_email))
      m.id as mailbox_id,
      lower(btrim(m.mailbox_email)) as mailbox_email,
      lower(btrim(t.google_account_email)) as google_account_email
    from public.admin_mailboxes m
    join public.gmail_oauth_tokens t
      on t.mailbox_id = m.id
     and lower(t.email) = lower(m.mailbox_email)
     and t.is_active is true
    where lower(m.mailbox_provider) = 'gmail'
      and m.status = 'active'
      and nullif(btrim(t.google_account_email), '') is not null
      and not exists (
        select 1
        from bridgefort_private.gmail_sync_throttle throttle
        where throttle.owner_user_id = m.user_id
          and lower(throttle.google_account_email) = lower(t.google_account_email)
          and (throttle.cooldown_until > now() or throttle.lock_until > now())
      )
    order by m.user_id, lower(m.mailbox_email), lower(t.google_account_email), m.id
  loop
    perform net.http_post(
      url := 'https://xyvspvtdaacqfmfocvhw.supabase.co/functions/v1/gmail-sync-to-db',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', v_gateway_key,
        'Authorization', 'Bearer ' || v_gateway_key,
        'x-bridgefort-cron-key', v_cron_token
      ),
      body := jsonb_build_object(
        'maxPerLabel', 25,
        'mailboxEmail', v_mailbox.mailbox_email,
        'mailboxId', v_mailbox.mailbox_id,
        'googleAccountEmail', v_mailbox.google_account_email
      )
    );
    v_queued := v_queued + 1;
  end loop;

  return v_queued;
end;
$function$;

-- Retire only the known obsolete unscoped job when this migration role
-- actually owns it. Supabase's cron.job includes a username column; never
-- attempt to unschedule another role's job or broaden pg_cron privileges.
do $retire_legacy_gmail_cron$
declare
  v_job record;
  v_has_username boolean;
begin
  if to_regclass('cron.job') is not null then
    select exists (
      select 1
      from information_schema.columns
      where table_schema = 'cron'
        and table_name = 'job'
        and column_name = 'username'
    ) into v_has_username;

    if v_has_username then
      for v_job in execute
        'select jobid from cron.job where jobname = $1 and username = $2'
        using 'gmail-sync-every-120-seconds', current_user
      loop
        execute 'select cron.unschedule($1)' using v_job.jobid;
      end loop;
    else
      -- Minimal isolated-test cron stand-in has no owner column; its jobs
      -- belong to the test migration role.
      for v_job in execute
        'select jobid from cron.job where jobname = $1'
        using 'gmail-sync-every-120-seconds'
      loop
        execute 'select cron.unschedule($1)' using v_job.jobid;
      end loop;
    end if;
  end if;
end;
$retire_legacy_gmail_cron$;


-- Attachment authorization is a separate release boundary: row-level access
-- to the mirrored email must never be treated as permission to fetch provider
-- bytes. Resolve the exact active assignment and Google identity here.
create or replace function public.authorize_private_gmail_attachment(
  p_email_id uuid,
  p_message_id text,
  p_mailbox_email text,
  p_user_id uuid
)
returns table (mailbox_id uuid, google_account_email text)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    e.gmail_mailbox_id,
    lower(e.gmail_google_account_email)
  from public.admin_emails e
  join public.admin_mailboxes m
    on m.id = e.gmail_mailbox_id
   and m.user_id = e.gmail_owner_user_id
   and lower(m.mailbox_email) = lower(e.account_email)
   and lower(m.mailbox_provider) = 'gmail'
   and m.status = 'active'
  join public.gmail_oauth_tokens t
    on t.mailbox_id = m.id
   and lower(t.email) = lower(m.mailbox_email)
   and lower(t.google_account_email) = lower(e.gmail_google_account_email)
   and t.is_active = true
  where e.id = p_email_id
    and e.source = 'gmail'
    and e.external_ref = p_message_id
    and lower(e.account_email) = lower(p_mailbox_email)
    and e.gmail_owner_user_id is not null
    and e.gmail_mailbox_id is not null
    and nullif(btrim(e.gmail_google_account_email), '') is not null
    and (
      e.gmail_owner_user_id = p_user_id
      or (
        (public.has_role(p_user_id, 'admin') or public.is_global_admin(p_user_id))
        and exists (
          select 1
          from public.admin_email_shares s
          where s.email_id = e.id
            and s.owner_user_id = e.gmail_owner_user_id
            and s.shared_with_user_id = p_user_id
        )
      )
    )
  limit 1;
$function$;

revoke all on function public.authorize_private_gmail_attachment(uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.authorize_private_gmail_attachment(uuid, text, text, uuid)
  to service_role;

comment on function public.authorize_private_gmail_attachment(uuid, text, text, uuid) is
  'Service-role-only authorization for Gmail attachment bytes. Requires the exact mirrored message, active owner assignment, active matching Google token and either owner access or an explicit non-revoked read share.';
