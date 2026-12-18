type MailboxMessageResult = {
  data: { id: string } | null;
  error: { message: string } | null;
};

type MailboxMessageQuery = {
  eq(column: string, value: string): MailboxMessageQuery;
  maybeSingle(): PromiseLike<MailboxMessageResult>;
};

type CallerScopedClient = {
  from(table: string): {
    select(columns: string): MailboxMessageQuery;
  };
};

/**
 * Checks message visibility through the caller's own Supabase JWT and RLS.
 * Never use the service-role client for this check: it bypasses row policies.
 */
export async function canReadResendMessage(client: unknown, emailId: string): Promise<boolean> {
  // Keep the external Supabase client type out of this helper's public signature;
  // its deeply generic query builder otherwise exceeds Deno's type-instantiation limit.
  const callerClient = client as CallerScopedClient;
  const { data, error } = await callerClient
    .from("admin_emails")
    .select("id")
    .eq("source", "resend")
    .eq("external_ref", emailId)
    .maybeSingle();

  if (error) throw new Error(`Unable to verify mailbox access: ${error.message}`);
  return Boolean(data?.id);
}
