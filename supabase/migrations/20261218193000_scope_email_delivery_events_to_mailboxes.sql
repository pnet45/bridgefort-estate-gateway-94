-- Restrict delivery-event metadata to mailboxes the caller is assigned to.
-- Global administrators retain the explicit cross-mailbox exception.
drop policy if exists "Admins can view email delivery events" on public.email_delivery_events;
drop policy if exists email_delivery_events_mailbox_read_authorized on public.email_delivery_events;

create policy email_delivery_events_mailbox_read_authorized
  on public.email_delivery_events
  for select
  to authenticated
  using (
    public.is_global_admin(auth.uid())
    or (
      public.admin_has_permission('admin:view_email_center')
      and (
        public.user_mailbox_access(auth.uid(), sender_email, provider)
        or public.user_mailbox_access(auth.uid(), recipient_email, provider)
      )
    )
  );
