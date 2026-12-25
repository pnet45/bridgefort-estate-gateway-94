-- Exercises the exact database authorization gate used by the
-- gmail-sync get-attachment action. This is isolated CI data only.
\set ON_ERROR_STOP on

do $attachment$
declare
  v_email_id uuid := '20000000-0000-0000-0000-000000000001';
  v_owner uuid := '10000000-0000-0000-0000-000000000001';
  v_recipient uuid := '10000000-0000-0000-0000-000000000002';
  v_other uuid := '10000000-0000-0000-0000-000000000003';
  v_global uuid := '10000000-0000-0000-0000-000000000005';
  v_mailbox_id uuid;
  v_google_email text;
  v_result record;
begin
  -- The preceding privacy behavior suite may have left a share for this
  -- fixture message. Start this endpoint-specific test from a clean state.
  delete from public.admin_email_shares
  where email_id=v_email_id and shared_with_user_id=v_recipient;

  select gmail_mailbox_id, gmail_google_account_email
    into v_mailbox_id, v_google_email
  from public.admin_emails
  where id=v_email_id and source='gmail';

  if v_mailbox_id is null or v_google_email is null then
    raise exception 'Fixture Gmail message must have an exact assignment and Google identity';
  end if;

  -- Owner can fetch only while the message mapping, assignment and exact token
  -- are all active.
  select * into v_result
  from public.authorize_private_gmail_attachment(
    v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_owner
  );
  if v_result.mailbox_id is distinct from v_mailbox_id
     or lower(v_result.google_account_email) is distinct from lower(v_google_email) then
    raise exception 'Owner attachment authorization did not return the exact message identity';
  end if;

  -- A different active Google identity on the same assignment must not be
  -- selected in place of the identity recorded on the mirrored message.
  insert into public.gmail_oauth_tokens(email,mailbox_id,google_account_email,is_active,connected_by)
  values ('account@bridgeforthomes.com',v_mailbox_id,'another.identity@gmail.com',true,v_owner);

  if exists (
    select 1 from public.authorize_private_gmail_attachment(
      v_email_id,'legacy-owner-message','wrong@bridgeforthomes.com',v_owner
    )
  ) then
    raise exception 'A mismatched mailbox email must not authorize attachment access';
  end if;

  if exists (
    select 1 from public.authorize_private_gmail_attachment(
      v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_other
    )
  ) then
    raise exception 'An unrelated administrator must not fetch a private Gmail attachment';
  end if;
  if exists (
    select 1 from public.authorize_private_gmail_attachment(
      v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_global
    )
  ) then
    raise exception 'Global Admin must not fetch a private Gmail attachment without an explicit share';
  end if;

  insert into public.admin_email_shares(email_id,owner_user_id,shared_with_user_id)
  values (v_email_id,v_owner,v_recipient);
  select * into v_result
  from public.authorize_private_gmail_attachment(
    v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_recipient
  );
  if v_result.mailbox_id is distinct from v_mailbox_id
     or lower(v_result.google_account_email) is distinct from lower(v_google_email) then
    raise exception 'An explicitly shared recipient must receive the exact message identity';
  end if;

  delete from public.admin_email_shares
  where email_id=v_email_id and shared_with_user_id=v_recipient;
  if exists (
    select 1 from public.authorize_private_gmail_attachment(
      v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_recipient
    )
  ) then
    raise exception 'Revoking a share must immediately revoke attachment access';
  end if;

  insert into public.admin_email_shares(email_id,owner_user_id,shared_with_user_id)
  values (v_email_id,v_owner,v_recipient);
  update public.admin_mailboxes set status='inactive' where id=v_mailbox_id;
  if exists (
    select 1 from public.authorize_private_gmail_attachment(
      v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_owner
    )
  ) then
    raise exception 'An inactive owner assignment must not authorize attachment access';
  end if;
  update public.admin_mailboxes set status='active' where id=v_mailbox_id;

  update public.gmail_oauth_tokens set is_active=false
  where mailbox_id=v_mailbox_id and lower(google_account_email)=lower(v_google_email);
  if exists (
    select 1 from public.authorize_private_gmail_attachment(
      v_email_id,'legacy-owner-message','account@bridgeforthomes.com',v_owner
    )
  ) then
    raise exception 'An inactive or disconnected exact Google identity must not authorize attachment access';
  end if;
  update public.gmail_oauth_tokens set is_active=true
  where mailbox_id=v_mailbox_id and lower(google_account_email)=lower(v_google_email);

  if has_function_privilege('authenticated','public.authorize_private_gmail_attachment(uuid,text,text,uuid)','execute')
     or has_function_privilege('anon','public.authorize_private_gmail_attachment(uuid,text,text,uuid)','execute') then
    raise exception 'Attachment authorization RPC must not be callable by public users';
  end if;
  if not has_function_privilege('service_role','public.authorize_private_gmail_attachment(uuid,text,text,uuid)','execute') then
    raise exception 'Service role must be able to authorize Gmail attachment requests';
  end if;
end
$attachment$;
