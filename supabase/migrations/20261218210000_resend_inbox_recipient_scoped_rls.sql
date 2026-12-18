-- Resend inbound messages belong to the mailbox they were received for.
-- Do not let an administrator gain access to another inbox merely because
-- their assigned mailbox address appears in the sender's From header.
-- Resend mailbox checks must explicitly use the "resend" provider; the helper
-- defaults to Gmail for legacy callers.
--
-- Preserve existing sender/recipient access for non-inbox Resend records and
-- for other mail providers, while making Resend inbox rows recipient-scoped.

drop policy if exists global_admin_all_select on public.admin_emails;
create policy global_admin_all_select
on public.admin_emails for select to authenticated
using (
  public.is_global_admin(auth.uid())
  or (
    source = 'resend'
    and folder = 'inbox'
    and public.user_mailbox_access(auth.uid(), to_email, 'resend')
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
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
    and public.user_mailbox_access(auth.uid(), to_email, 'resend')
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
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
    and public.user_mailbox_access(auth.uid(), to_email, 'resend')
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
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
    and public.user_mailbox_access(auth.uid(), to_email, 'resend')
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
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
    and public.user_mailbox_access(auth.uid(), to_email, 'resend')
  )
  or (
    source = 'resend'
    and folder is distinct from 'inbox'
    and (
      public.user_mailbox_access(auth.uid(), to_email, 'resend')
      or public.user_mailbox_access(auth.uid(), from_email, 'resend')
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
