-- Reapply mailbox-scoped RLS after the initial Email Center assignment rollout.
drop policy if exists email_assignments_read_authorized on public.email_message_assignments;
create policy email_assignments_read_authorized on public.email_message_assignments
for select to authenticated using (
  (
    public.is_global_admin(auth.uid())
    or public.can_manage_mailboxes(auth.uid())
    or public.user_has_permission(auth.uid(), 'admin:assign_email')
    or assigned_to = auth.uid()
  )
  and (
    public.user_mailbox_access(auth.uid(), mailbox_email, 'resend')
    or public.user_mailbox_access(auth.uid(), mailbox_email, 'gmail')
  )
);

drop policy if exists email_assignment_history_read_authorized on public.email_message_assignment_history;
create policy email_assignment_history_read_authorized on public.email_message_assignment_history
for select to authenticated using (
  (
    public.is_global_admin(auth.uid())
    or public.can_manage_mailboxes(auth.uid())
    or public.user_has_permission(auth.uid(), 'admin:assign_email')
    or changed_by = auth.uid()
    or exists (
      select 1 from public.email_message_assignments a
      where a.id = assignment_id and a.assigned_to = auth.uid()
    )
  )
  and (
    public.user_mailbox_access(auth.uid(), mailbox_email, 'resend')
    or public.user_mailbox_access(auth.uid(), mailbox_email, 'gmail')
  )
);
