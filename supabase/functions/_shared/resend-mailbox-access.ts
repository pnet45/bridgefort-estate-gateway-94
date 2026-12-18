type MailboxMessageQuery = {
  eq(column: string, value: string): MailboxMessageQuery;
  maybeSingle(): Promise<{ data: { id: string } | null; error: { message: string } | null }>;
};

type CallerScopedClient = {
  from(table: "admin_emails"): {
    select(columns: "id"): MailboxMessageQuery;
  };
};

/**
 * Checks message visibility through the caller's own Supabase JWT and RLS.
 * Never use the service-role client for this check: it bypasses row policies.
 */
export async function canReadResendMessage(client: CallerScopedClient, emailId: string): Promise<boolean> {
  const { data, error } = await client
    .from("admin_emails")
    .select("id")
    .eq("source", "resend")
    .eq("external_ref", emailId)
    .maybeSingle();

  if (error) throw new Error(`Unable to verify mailbox access: ${error.message}`);
  return Boolean(data?.id);
}
