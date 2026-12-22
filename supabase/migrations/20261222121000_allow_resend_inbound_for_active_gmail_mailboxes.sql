-- Resend is the transport, not the mailbox identity. A Resend inbound webhook
-- may legitimately deliver to an address that is assigned to a Gmail mailbox.
-- Preserve recipient-only access while allowing the exact active mailbox under
-- either provider. Sender-address access is never used for inbox rows.

drop policy if exists global_admin_all_select on public.admin_emails;
create policy global_admin_all_select
on public.admin_emails for select to authenticated
using (
  public.is_global_admin(auth.uid())
  or (
    source = 'resend'
    and folder = 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
    )
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
  or (
    source is distinct from 'resend'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
);

drop policy if exists global_admin_all_insert on public.admin_emails;
create policy global_admin_all_insert
on public.admin_emails for insert to authenticated
with check (
  public.is_global_admin(auth.uid())
  or (
    source = 'resend'
    and folder = 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
    )
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
  or (
    source is distinct from 'resend'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
);

drop policy if exists global_admin_all_update on public.admin_emails;
create policy global_admin_all_update
on public.admin_emails for update to authenticated
using (
  public.is_global_admin(auth.uid())
  or (
    source = 'resend'
    and folder = 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
    )
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
  or (
    source is distinct from 'resend'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
)
with check (
  public.is_global_admin(auth.uid())
  or (
    source = 'resend'
    and folder = 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
    )
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
  or (
    source is distinct from 'resend'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
);

drop policy if exists global_admin_all_delete on public.admin_emails;
create policy global_admin_all_delete
on public.admin_emails for delete to authenticated
using (
  public.is_global_admin(auth.uid())
  or (
    source = 'resend'
    and folder = 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
    )
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
  or (
    source is distinct from 'resend'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'gmail')
      or public.user_mailbox_access(auth.uid(), from_email, 'gmail')
    )
  )
);
