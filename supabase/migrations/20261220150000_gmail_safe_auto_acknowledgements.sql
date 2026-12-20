-- Gmail auto-acknowledgement foundation. Disabled by default for every mailbox.
alter table public.gmail_oauth_tokens
  add column if not exists gmail_auto_ack_enabled boolean not null default false,
  add column if not exists gmail_granted_scopes text[] not null default '{}',
  add column if not exists gmail_history_cursor text,
  add column if not exists gmail_auto_ack_last_error text;

create table if not exists public.gmail_auto_ack_events (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references public.admin_mailboxes(id) on delete cascade,
  gmail_message_id text not null,
  status text not null default 'pending' check (status in ('pending','processing','sent','skipped','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  lease_expires_at timestamptz,
  provider_message_id text,
  last_error text,
  received_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint gmail_auto_ack_events_mailbox_message_unique unique (mailbox_id, gmail_message_id)
);
create index if not exists gmail_auto_ack_events_retry_idx
  on public.gmail_auto_ack_events (status, lease_expires_at)
  where status in ('pending','failed','processing');
alter table public.gmail_auto_ack_events enable row level security;
revoke all on public.gmail_auto_ack_events from anon, authenticated;
grant all on public.gmail_auto_ack_events to service_role;

create or replace function private.claim_gmail_auto_ack_event(_mailbox_id uuid, _gmail_message_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare _event_id uuid;
begin
  insert into public.gmail_auto_ack_events (mailbox_id, gmail_message_id)
  values (_mailbox_id, _gmail_message_id)
  on conflict (mailbox_id, gmail_message_id) do nothing;
  update public.gmail_auto_ack_events
  set status = 'processing', attempts = attempts + 1,
      lease_expires_at = now() + interval '5 minutes',
      last_error = null, updated_at = now()
  where mailbox_id = _mailbox_id and gmail_message_id = _gmail_message_id
    and (status in ('pending','failed') or (status = 'processing' and lease_expires_at < now()))
  returning id into _event_id;
  return _event_id;
end;
$$;
revoke all on function private.claim_gmail_auto_ack_event(uuid, text) from public, anon, authenticated;
grant execute on function private.claim_gmail_auto_ack_event(uuid, text) to service_role;

do $do$ declare existing_job record; begin
  for existing_job in select jobid from cron.job where jobname = 'bridgefort-gmail-auto-acknowledgements' loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end $do$;
select cron.schedule('bridgefort-gmail-auto-acknowledgements', '*/2 * * * *', $job$
  select net.http_post(
    url := 'https://xyvspvtdaacqfmfocvhw.supabase.co/functions/v1/gmail-auto-ack',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-bridgefort-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'inactive_account_reminders_cron_token')
    ),
    body := jsonb_build_object('source', 'pg_cron', 'scheduled_at', now())
  );
$job$);
