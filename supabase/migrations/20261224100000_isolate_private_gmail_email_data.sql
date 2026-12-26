-- Isolate administrator-owned Gmail imports from shared departmental mail.
-- Gmail content must not inherit the Global Admin mailbox visibility bypass.
-- Legacy Gmail rows are backfilled only when the company mailbox has one
-- unambiguous administrator owner. Ambiguous legacy rows remain quarantined
-- (owner NULL) until that administrator re-syncs the relevant Google account.

alter table public.admin_emails
  add column if not exists gmail_owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists gmail_mailbox_id uuid references public.admin_mailboxes(id) on delete set null,
  add column if not exists gmail_google_account_email text;

alter table public.email_delivery_events
  add column if not exists gmail_owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists gmail_mailbox_id uuid references public.admin_mailboxes(id) on delete set null,
  add column if not exists gmail_google_account_email text;

-- Preserve the old source/external_ref uniqueness for non-Gmail messages while
-- allowing the same Gmail provider message ID to exist under distinct
-- owner / company-mailbox / Google-identity scopes. Duplicate assignment rows
-- for the same owner and identity intentionally collapse to one local message.
alter table public.admin_emails
  add column if not exists gmail_scope text generated always as (
    case
      when source = 'gmail' then
        coalesce(gmail_owner_user_id::text, 'legacy') || ':' ||
        coalesce(lower(account_email), '') || ':' ||
        coalesce(lower(gmail_google_account_email), '')
      else ''
    end
  ) stored;

alter table public.admin_emails
  drop constraint if exists admin_emails_source_external_ref_key;
drop index if exists public.admin_emails_source_external_ref_key;
create unique index if not exists admin_emails_source_external_ref_scope_key
  on public.admin_emails (source, external_ref, gmail_scope);

create index if not exists idx_admin_emails_gmail_owner_created
  on public.admin_emails (gmail_owner_user_id, created_at desc)
  where source = 'gmail';

create index if not exists idx_admin_emails_gmail_assignment
  on public.admin_emails (gmail_mailbox_id, gmail_google_account_email)
  where source = 'gmail';

create index if not exists idx_email_delivery_events_gmail_owner
  on public.email_delivery_events (gmail_owner_user_id, created_at desc)
  where provider = 'gmail';

create index if not exists idx_email_delivery_events_gmail_assignment
  on public.email_delivery_events (gmail_mailbox_id, gmail_google_account_email, provider_message_id)
  where provider = 'gmail';

-- Safely retain old Gmail history where there is exactly one administrator
-- associated with that company mailbox. Do not guess ownership where the
-- mailbox has been assigned to multiple administrators.
with unique_mailbox_owners as (
  select lower(mailbox_email) as mailbox_email,
         (array_agg(distinct user_id))[1] as owner_user_id
  from public.admin_mailboxes
  where lower(mailbox_provider) = 'gmail'
  group by lower(mailbox_email)
  having count(distinct user_id) = 1
)
update public.admin_emails e
set gmail_owner_user_id = o.owner_user_id
from unique_mailbox_owners o
where e.source = 'gmail'
  and lower(e.account_email) = o.mailbox_email
  and e.gmail_owner_user_id is null;

with unique_mailbox_owners as (
  select lower(mailbox_email) as mailbox_email,
         (array_agg(distinct user_id))[1] as owner_user_id
  from public.admin_mailboxes
  where lower(mailbox_provider) = 'gmail'
  group by lower(mailbox_email)
  having count(distinct user_id) = 1
)
update public.email_delivery_events d
set gmail_owner_user_id = o.owner_user_id
from unique_mailbox_owners o
where d.provider = 'gmail'
  and lower(coalesce(d.source_reference, d.sender_email, d.recipient_email)) = o.mailbox_email
  and d.gmail_owner_user_id is null;

-- Associate legacy rows with a precise Google identity only where there is
-- exactly one active assignment/token pair. Multiple-account history remains
-- private to its unique owner, but is not falsely attributed to an identity.
with unique_active_identity as (
  select lower(m.mailbox_email) as mailbox_email,
         m.user_id as owner_user_id,
         (array_agg(t.mailbox_id order by t.mailbox_id))[1] as mailbox_id,
         (array_agg(lower(t.google_account_email) order by t.updated_at desc))[1] as google_account_email
  from public.admin_mailboxes m
  join public.gmail_oauth_tokens t
    on t.mailbox_id = m.id
   and t.is_active = true
   and lower(t.email) = lower(m.mailbox_email)
  where lower(m.mailbox_provider) = 'gmail'
    and m.status = 'active'
  group by lower(m.mailbox_email), m.user_id
  having count(distinct lower(t.google_account_email)) = 1
)
update public.admin_emails e
set gmail_mailbox_id = i.mailbox_id,
    gmail_google_account_email = i.google_account_email
from unique_active_identity i
where e.source = 'gmail'
  and e.gmail_owner_user_id = i.owner_user_id
  and lower(e.account_email) = i.mailbox_email
  and e.gmail_mailbox_id is null;

with unique_active_identity as (
  select lower(m.mailbox_email) as mailbox_email,
         m.user_id as owner_user_id,
         (array_agg(t.mailbox_id order by t.mailbox_id))[1] as mailbox_id,
         (array_agg(lower(t.google_account_email) order by t.updated_at desc))[1] as google_account_email
  from public.admin_mailboxes m
  join public.gmail_oauth_tokens t
    on t.mailbox_id = m.id
   and t.is_active = true
   and lower(t.email) = lower(m.mailbox_email)
  where lower(m.mailbox_provider) = 'gmail'
    and m.status = 'active'
  group by lower(m.mailbox_email), m.user_id
  having count(distinct lower(t.google_account_email)) = 1
)
update public.email_delivery_events d
set gmail_mailbox_id = i.mailbox_id,
    gmail_google_account_email = i.google_account_email
from unique_active_identity i
where d.provider = 'gmail'
  and d.gmail_owner_user_id = i.owner_user_id
  and lower(coalesce(d.source_reference, d.sender_email, d.recipient_email)) = i.mailbox_email
  and d.gmail_mailbox_id is null;

-- Explicit, owner-controlled sharing. A recipient gets read access only;
-- ownership and all share changes remain with the original administrator.
create table if not exists public.admin_email_shares (
  id uuid primary key default gen_random_uuid(),
  email_id uuid not null references public.admin_emails(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  shared_with_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint admin_email_shares_distinct_users check (owner_user_id <> shared_with_user_id),
  constraint admin_email_shares_unique unique (email_id, shared_with_user_id)
);

alter table public.admin_email_shares enable row level security;
revoke all on public.admin_email_shares from public, anon;
revoke insert, update, delete on public.admin_email_shares from authenticated;
grant select on public.admin_email_shares to authenticated;
grant all on public.admin_email_shares to service_role;

drop policy if exists admin_email_shares_select_owner_or_recipient on public.admin_email_shares;
create policy admin_email_shares_select_owner_or_recipient
on public.admin_email_shares for select to authenticated
using (
  owner_user_id = auth.uid()
  or (shared_with_user_id = auth.uid() and (public.has_role(auth.uid(), 'admin') or public.is_global_admin(auth.uid())))
);

drop policy if exists admin_email_shares_insert_owner_only on public.admin_email_shares;
create policy admin_email_shares_insert_owner_only
on public.admin_email_shares for insert to authenticated
with check (
  owner_user_id = auth.uid()
  and exists (
    select 1
    from public.admin_emails e
    where e.id = email_id
      and e.source = 'gmail'
      and e.gmail_owner_user_id = auth.uid()
  )
  and (public.has_role(shared_with_user_id, 'admin') or public.is_global_admin(shared_with_user_id))
);

drop policy if exists admin_email_shares_delete_owner_only on public.admin_email_shares;
create policy admin_email_shares_delete_owner_only
on public.admin_email_shares for delete to authenticated
using (owner_user_id = auth.uid());

-- Replace permissive legacy policies. Every Gmail operation is owner-scoped;
-- Global Admin / manager status does not override Gmail privacy.
drop policy if exists global_admin_all_select on public.admin_emails;
drop policy if exists global_admin_all_insert on public.admin_emails;
drop policy if exists global_admin_all_update on public.admin_emails;
drop policy if exists global_admin_all_delete on public.admin_emails;

create policy admin_emails_private_gmail_select
on public.admin_emails for select to authenticated
using (
  (
    source = 'gmail'
    and (
      gmail_owner_user_id = auth.uid()
      or exists (
        select 1 from public.admin_email_shares s
        where s.email_id = admin_emails.id
          and s.shared_with_user_id = auth.uid()
      )
    )
  )
  or (
    source is distinct from 'gmail'
    and (
      is_global_admin(auth.uid())
      or (
        source = 'resend' and folder = 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail'))
      )
      or (
        source = 'resend' and folder is distinct from 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'resend')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
      or (
        source is distinct from 'resend'
        and (user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
    )
  )
);

create policy admin_emails_private_gmail_insert
on public.admin_emails for insert to authenticated
with check (
  (
    source = 'gmail'
    and gmail_owner_user_id = auth.uid()
    and exists (
      select 1 from public.admin_mailboxes m
      where m.id = gmail_mailbox_id
        and m.user_id = auth.uid()
        and m.status = 'active'
        and lower(m.mailbox_provider) = 'gmail'
    )
  )
  or (
    source is distinct from 'gmail'
    and (
      is_global_admin(auth.uid())
      or (
        source = 'resend' and folder = 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail'))
      )
      or (
        source = 'resend' and folder is distinct from 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'resend')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
      or (
        source is distinct from 'resend'
        and (user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
    )
  )
);

create policy admin_emails_private_gmail_update
on public.admin_emails for update to authenticated
using (
  (source = 'gmail' and gmail_owner_user_id = auth.uid())
  or (
    source is distinct from 'gmail'
    and (
      is_global_admin(auth.uid())
      or (
        source = 'resend' and folder = 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail'))
      )
      or (
        source = 'resend' and folder is distinct from 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'resend')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
      or (
        source is distinct from 'resend'
        and (user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
    )
  )
)
with check (
  (source = 'gmail' and gmail_owner_user_id = auth.uid())
  or (
    source is distinct from 'gmail'
    and (
      is_global_admin(auth.uid())
      or (
        source = 'resend' and folder = 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail'))
      )
      or (
        source = 'resend' and folder is distinct from 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'resend')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
      or (
        source is distinct from 'resend'
        and (user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
    )
  )
);

create policy admin_emails_private_gmail_delete
on public.admin_emails for delete to authenticated
using (
  (source = 'gmail' and gmail_owner_user_id = auth.uid())
  or (
    source is distinct from 'gmail'
    and (
      is_global_admin(auth.uid())
      or (
        source = 'resend' and folder = 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail'))
      )
      or (
        source = 'resend' and folder is distinct from 'inbox'
        and (user_mailbox_access(auth.uid(), to_email, 'resend')
          or user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'resend')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
      or (
        source is distinct from 'resend'
        and (user_mailbox_access(auth.uid(), to_email, 'gmail')
          or user_mailbox_access(auth.uid(), from_email, 'gmail'))
      )
    )
  )
);

-- Delivery monitoring follows the same owner/share boundary for Gmail, while
-- non-Gmail delivery monitoring retains its existing permission/mailbox scope.
drop policy if exists email_delivery_events_mailbox_read_authorized on public.email_delivery_events;
create policy email_delivery_events_mailbox_read_authorized
on public.email_delivery_events for select to authenticated
using (
  (
    provider = 'gmail'
    and (
      gmail_owner_user_id = auth.uid()
      or exists (
        select 1
        from public.admin_emails e
        join public.admin_email_shares s on s.email_id = e.id
        where e.source = 'gmail'
          and e.external_ref = email_delivery_events.provider_message_id
          and e.gmail_mailbox_id = email_delivery_events.gmail_mailbox_id
          and lower(e.gmail_google_account_email) = lower(email_delivery_events.gmail_google_account_email)
          and s.shared_with_user_id = auth.uid()
      )
    )
  )
  or (
    provider is distinct from 'gmail'
    and (
      is_global_admin(auth.uid())
      or (
        admin_has_permission('admin:view_email_center')
        and (
          user_mailbox_access(auth.uid(), sender_email, provider)
          or user_mailbox_access(auth.uid(), recipient_email, provider)
        )
      )
    )
  )
);

comment on column public.admin_emails.gmail_owner_user_id is
  'Owner of a private Gmail import. NULL legacy rows with ambiguous ownership are intentionally hidden pending safe re-sync.';
comment on column public.admin_emails.gmail_mailbox_id is
  'Exact admin_mailboxes assignment that owns this Gmail message.';
comment on column public.admin_emails.gmail_google_account_email is
  'Exact connected Google identity that supplied this Gmail message.';
comment on table public.admin_email_shares is
  'Explicit owner-controlled, read-only sharing of private Gmail messages with another administrator.';

-- Gmail attachments are fetched through the authenticated gmail-sync Edge
-- Function using the owner assignment's OAuth token. The email-attachments
-- Storage bucket remains for shared Resend inbound attachments and is not
-- used as a public or shared store for private Gmail content.

-- OAuth token rows contain refresh credentials. No authenticated administrator,
-- including a Global Admin or Super Admin, may read or mutate another user's
-- token row directly. OAuth and sync Edge Functions use service_role only after
-- validating the exact active assignment and authenticated owner.
drop policy if exists super_admin_all_select on public.gmail_oauth_tokens;
drop policy if exists super_admin_all_insert on public.gmail_oauth_tokens;
drop policy if exists super_admin_all_update on public.gmail_oauth_tokens;
drop policy if exists super_admin_all_delete on public.gmail_oauth_tokens;
revoke all on public.gmail_oauth_tokens from public, anon, authenticated;
grant all on public.gmail_oauth_tokens to service_role;

-- The owner can discover only administrator share targets while owning the
-- specific Gmail message. The function never exposes this directory globally.
create or replace function public.get_admin_email_share_targets(_email_id uuid)
returns table (user_id uuid, display_name text, email text)
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $function$
  select
    p.id as user_id,
    nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), '') as display_name,
    u.email::text as email
  from public.admin_emails e
  join public.profiles p on p.id <> auth.uid()
  join auth.users u on u.id = p.id
  where e.id = _email_id
    and e.source = 'gmail'
    and e.gmail_owner_user_id = auth.uid()
    and (public.has_role(p.id, 'admin') or public.is_global_admin(p.id))
  order by lower(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), lower(u.email);
$function$;

revoke all on function public.get_admin_email_share_targets(uuid) from public, anon;
grant execute on function public.get_admin_email_share_targets(uuid) to authenticated;

-- Apply the complete share list atomically so a partial insert/delete cannot
-- leave permissions in an unexpected intermediate state.
create or replace function public.set_admin_email_shares(_email_id uuid, _shared_user_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_owner uuid := auth.uid();
  v_count integer;
begin
  if v_owner is null or not exists (
    select 1 from public.admin_emails e
    where e.id = _email_id and e.source = 'gmail'
      and e.gmail_owner_user_id = v_owner
  ) then
    raise exception 'Only the Gmail message owner can change sharing permissions'
      using errcode = '42501';
  end if;

  if exists (
    select 1
    from unnest(coalesce(_shared_user_ids, '{}'::uuid[])) target(user_id)
    where target.user_id = v_owner
       or not (public.has_role(target.user_id, 'admin') or public.is_global_admin(target.user_id))
  ) then
    raise exception 'Every shared recipient must be an active administrator'
      using errcode = '42501';
  end if;

  delete from public.admin_email_shares s
  where s.email_id = _email_id
    and s.owner_user_id = v_owner
    and not (s.shared_with_user_id = any(coalesce(_shared_user_ids, '{}'::uuid[])));

  insert into public.admin_email_shares(email_id, owner_user_id, shared_with_user_id)
  select _email_id, v_owner, target.user_id
  from (
    select distinct unnest(coalesce(_shared_user_ids, '{}'::uuid[])) as user_id
  ) target
  on conflict (email_id, shared_with_user_id) do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.set_admin_email_shares(uuid, uuid[]) from public, anon;
grant execute on function public.set_admin_email_shares(uuid, uuid[]) to authenticated;

-- OAuth state is bound to one exact owner assignment so the callback cannot
-- infer ownership from a shared mailbox address or select another admin's row.
alter table public.gmail_oauth_state
  add column if not exists mailbox_id uuid references public.admin_mailboxes(id) on delete set null;

-- Verify the private cron token server-side. The token remains in Vault and
-- is never sent as a Bearer JWT to the Supabase Edge gateway.
create or replace function public.is_valid_gmail_sync_cron_token(p_token text)
returns boolean
language sql
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from vault.decrypted_secrets ds
    where ds.name = 'gmail_sync_service_role_key'
      and ds.decrypted_secret = p_token
  );
$function$;

revoke all on function public.is_valid_gmail_sync_cron_token(text)
  from public, anon, authenticated;
grant execute on function public.is_valid_gmail_sync_cron_token(text)
  to service_role;

comment on function public.is_valid_gmail_sync_cron_token(text) is
  'Internal verifier for the Gmail sync cron token stored in Supabase Vault; returns only a boolean.';

-- A newly connected Google identity is owned by the exact assignment and is
-- eligible for scheduled sync without editing the assignment allow-list.
-- The gateway API key routes the request; the separate Vault cron token is
-- verified by the service-role-only RPC in gmail-sync-to-db.
create schema if not exists bridgefort_private authorization postgres;
revoke all on schema bridgefort_private from public, anon, authenticated, service_role;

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
    where m.mailbox_provider = 'gmail'
      and m.status = 'active'
      and nullif(btrim(t.google_account_email), '') is not null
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

revoke all on function bridgefort_private.schedule_active_gmail_mailbox_syncs()
  from public, anon, authenticated, service_role;

comment on function bridgefort_private.schedule_active_gmail_mailbox_syncs() is
  'Internal cron entry point. Queues Gmail sync for each active owner-assignment / connected Google identity pair; no pre-filled identity allow-list is required. The gateway key and private cron token are loaded from Vault.';

-- Do not let an authenticated owner rewrite the identity binding on a Gmail
-- row. Otherwise a forged mailbox_id / Google identity could turn an owned
-- message row into a confused-deputy request for another assignment's token.
create or replace function public.prevent_gmail_owner_binding_changes()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if (old.source = 'gmail' or new.source = 'gmail')
     and current_user not in ('service_role', 'postgres', 'supabase_admin') then
    if new.source is distinct from old.source
       or new.gmail_owner_user_id is distinct from old.gmail_owner_user_id
       or new.gmail_mailbox_id is distinct from old.gmail_mailbox_id
       or new.gmail_google_account_email is distinct from old.gmail_google_account_email
       or new.external_ref is distinct from old.external_ref
       or new.account_email is distinct from old.account_email then
      raise exception 'Gmail message ownership and provider identity fields are immutable';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_prevent_gmail_owner_binding_changes on public.admin_emails;
create trigger trg_prevent_gmail_owner_binding_changes
before update on public.admin_emails
for each row execute function public.prevent_gmail_owner_binding_changes();

-- The mailbox picker must not reveal another administrator's Gmail identity
-- connection state. Global mailbox-management permissions continue to expose
-- shared non-Gmail/Resend mailboxes, but Gmail assignments remain owner-only.
create or replace function public.get_available_mailboxes(_user_id uuid)
returns table (mailbox_email text, mailbox_provider text, is_connected boolean)
language sql
stable
security definer
set search_path = public
as $function$
  select
    m.mailbox_email,
    m.mailbox_provider,
    case
      when lower(m.mailbox_provider) <> 'gmail' then true
      else exists (
        select 1
        from public.admin_mailboxes owner_assignment
        join public.gmail_oauth_tokens t
          on t.mailbox_id = owner_assignment.id
         and lower(t.email) = lower(owner_assignment.mailbox_email)
         and t.is_active = true
         and nullif(btrim(t.google_account_email), '') is not null
        where owner_assignment.user_id = m.user_id
          and lower(owner_assignment.mailbox_email) = lower(m.mailbox_email)
          and lower(owner_assignment.mailbox_provider) = 'gmail'
          and owner_assignment.status = 'active'
      )
    end as is_connected
  from (
    select distinct
      am.user_id,
      am.mailbox_email,
      am.mailbox_provider
    from public.admin_mailboxes am
    where am.user_id = _user_id
      and am.status = 'active'
    union
    select distinct
      am.user_id,
      am.mailbox_email,
      am.mailbox_provider
    from public.admin_mailboxes am
    where am.status = 'active'
      and lower(am.mailbox_provider) <> 'gmail'
      and public.user_has_permission(_user_id, 'admin:all')
  ) m
  where (
    (lower(m.mailbox_provider) = 'gmail' and m.user_id = auth.uid())
    or (
      lower(m.mailbox_provider) <> 'gmail'
      and (
        _user_id = auth.uid()
        or public.user_has_permission(auth.uid(), 'admin:manage_permissions')
      )
    )
  )
  order by m.mailbox_email;
$function$;

revoke all on function public.get_available_mailboxes(uuid) from public, anon;
grant execute on function public.get_available_mailboxes(uuid) to authenticated;


-- provider_account_id previously held a shared allow-list of Google addresses.
-- Google identities now live only in owner-scoped OAuth token rows, so remove
-- legacy addresses from the shared assignment table and prevent them returning.
update public.admin_mailboxes
set provider_account_id = null
where lower(mailbox_provider) = 'gmail'
  and provider_account_id is not null;

create or replace function public.clear_shared_gmail_provider_account_id()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if lower(new.mailbox_provider) = 'gmail'
     or (tg_op = 'UPDATE' and lower(old.mailbox_provider) = 'gmail') then
    new.provider_account_id := null;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_clear_shared_gmail_provider_account_id on public.admin_mailboxes;
create trigger trg_clear_shared_gmail_provider_account_id
before insert or update
on public.admin_mailboxes
for each row execute function public.clear_shared_gmail_provider_account_id();

comment on column public.admin_mailboxes.provider_account_id is
  'Legacy non-Gmail provider reference only. Gmail Google identities are stored in owner-scoped gmail_oauth_tokens and must never be stored or exposed on shared assignment rows.';

-- A mailbox manager may administer the company assignment, but must not
-- transfer, deactivate or delete an active Gmail identity out from under its
-- owner. The owner disconnects all Google identities first; then the
-- assignment may be changed or removed through the normal manager workflow.
create or replace function public.protect_active_gmail_assignment_owner()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_role text := coalesce(auth.role(), current_user);
begin
  if lower(old.mailbox_provider) = 'gmail'
     and v_role not in ('service_role', 'postgres', 'supabase_admin')
     and exists (
       select 1 from public.gmail_oauth_tokens t
       where t.mailbox_id = old.id and t.is_active = true
     ) then
    if tg_op = 'DELETE' then
      raise exception 'The assigned administrator must disconnect their Google accounts from Email Center before this Gmail assignment can be transferred, deactivated or removed';
    elsif new.user_id is distinct from old.user_id
       or new.mailbox_email is distinct from old.mailbox_email
       or new.mailbox_provider is distinct from old.mailbox_provider
       or new.status is distinct from old.status then
      raise exception 'The assigned administrator must disconnect their Google accounts from Email Center before this Gmail assignment can be transferred, deactivated or removed';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_protect_active_gmail_assignment_owner on public.admin_mailboxes;
create trigger trg_protect_active_gmail_assignment_owner
before update or delete on public.admin_mailboxes
for each row execute function public.protect_active_gmail_assignment_owner();

-- Gmail messages use owner-controlled sharing, never the shared staff-assignment
-- workflow. Block new/updated Gmail assignments even through SECURITY DEFINER RPCs.
create or replace function public.prevent_private_gmail_message_assignment()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if lower(coalesce(new.message_source, '')) = 'gmail' then
    raise exception 'Private Gmail messages can only be shared by their owner from Email Center';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_prevent_private_gmail_message_assignment on public.email_message_assignments;
create trigger trg_prevent_private_gmail_message_assignment
before insert or update on public.email_message_assignments
for each row execute function public.prevent_private_gmail_message_assignment();

-- Remove Gmail assignment metadata from direct table reads by mailbox managers,
-- including Global Admins. Shared Resend assignment visibility is unchanged.
drop policy if exists email_assignments_read_authorized on public.email_message_assignments;
create policy email_assignments_read_authorized
on public.email_message_assignments for select to authenticated
using (
  message_source <> 'gmail'
  and (
    is_global_admin(auth.uid())
    or can_manage_mailboxes(auth.uid())
    or user_has_permission(auth.uid(), 'admin:assign_email')
    or assigned_to = auth.uid()
  )
  and (
    user_mailbox_access(auth.uid(), mailbox_email, 'resend')
    or user_mailbox_access(auth.uid(), mailbox_email, 'gmail')
  )
);

drop policy if exists email_assignment_history_read_authorized on public.email_message_assignment_history;
create policy email_assignment_history_read_authorized
on public.email_message_assignment_history for select to authenticated
using (
  message_source <> 'gmail'
  and (
    is_global_admin(auth.uid())
    or can_manage_mailboxes(auth.uid())
    or user_has_permission(auth.uid(), 'admin:assign_email')
    or changed_by = auth.uid()
    or exists (
      select 1 from public.email_message_assignments a
      where a.id = email_message_assignment_history.assignment_id
        and a.assigned_to = auth.uid()
        and a.message_source <> 'gmail'
    )
  )
  and (
    user_mailbox_access(auth.uid(), mailbox_email, 'resend')
    or user_mailbox_access(auth.uid(), mailbox_email, 'gmail')
  )
);

create or replace function public.get_email_message_assignments(_mailbox_email text)
returns table (
  id uuid,
  mailbox_email text,
  message_source text,
  message_id text,
  assigned_to uuid,
  assigned_by uuid,
  status text,
  assigned_at timestamptz,
  updated_at timestamptz,
  assigned_to_name text,
  assigned_by_name text
)
language plpgsql
stable
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not (
    user_mailbox_access(auth.uid(), lower(trim(_mailbox_email)), 'gmail')
    or user_mailbox_access(auth.uid(), lower(trim(_mailbox_email)), 'resend')
  ) then
    raise exception 'Mailbox access required' using errcode='42501';
  end if;
  return query
  select
    a.id, a.mailbox_email, a.message_source, a.message_id, a.assigned_to,
    a.assigned_by, a.status, a.assigned_at, a.updated_at,
    nullif(trim(concat_ws(' ', assigned_profile.first_name, assigned_profile.last_name)), ''),
    nullif(trim(concat_ws(' ', assigner_profile.first_name, assigner_profile.last_name)), '')
  from public.email_message_assignments a
  left join public.profiles assigned_profile on assigned_profile.id = a.assigned_to
  left join public.profiles assigner_profile on assigner_profile.id = a.assigned_by
  where a.mailbox_email = lower(trim(_mailbox_email))
    and a.message_source <> 'gmail'
    and (
      is_global_admin(auth.uid())
      or can_manage_mailboxes(auth.uid())
      or user_has_permission(auth.uid(), 'admin:assign_email')
      or a.assigned_to = auth.uid()
    )
  order by a.updated_at desc;
end;
$function$;

create or replace function public.get_email_message_assignment_history(_assignment_id uuid)
returns table (
  id uuid,
  assignment_id uuid,
  mailbox_email text,
  message_source text,
  message_id text,
  action text,
  previous_assignee uuid,
  new_assignee uuid,
  previous_status text,
  new_status text,
  changed_by uuid,
  changed_at timestamptz,
  previous_assignee_name text,
  new_assignee_name text,
  changed_by_name text
)
language plpgsql
stable
security definer
set search_path = public
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode='42501';
  end if;
  if not exists (
    select 1
    from public.email_message_assignments a
    where a.id = _assignment_id
      and a.message_source <> 'gmail'
      and (
        is_global_admin(auth.uid())
        or can_manage_mailboxes(auth.uid())
        or user_has_permission(auth.uid(), 'admin:assign_email')
        or a.assigned_to = auth.uid()
      )
      and (
        user_mailbox_access(auth.uid(), a.mailbox_email, 'gmail')
        or user_mailbox_access(auth.uid(), a.mailbox_email, 'resend')
      )
  ) then
    raise exception 'Not authorised to view this assignment history' using errcode='42501';
  end if;
  return query
  select
    h.id, h.assignment_id, h.mailbox_email, h.message_source, h.message_id,
    h.action, h.previous_assignee, h.new_assignee, h.previous_status,
    h.new_status, h.changed_by, h.changed_at,
    nullif(trim(concat_ws(' ', previous_profile.first_name, previous_profile.last_name)), ''),
    nullif(trim(concat_ws(' ', next_profile.first_name, next_profile.last_name)), ''),
    nullif(trim(concat_ws(' ', actor_profile.first_name, actor_profile.last_name)), '')
  from public.email_message_assignment_history h
  join public.email_message_assignments a on a.id = h.assignment_id
  left join public.profiles previous_profile on previous_profile.id = h.previous_assignee
  left join public.profiles next_profile on next_profile.id = h.new_assignee
  left join public.profiles actor_profile on actor_profile.id = h.changed_by
  where h.assignment_id = _assignment_id
    and a.message_source <> 'gmail'
  order by h.changed_at desc;
end;
$function$;

