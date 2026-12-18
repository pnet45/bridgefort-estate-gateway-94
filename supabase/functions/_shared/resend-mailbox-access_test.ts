import { canReadResendMessage } from "./resend-mailbox-access.ts";

Deno.test("allows Resend message reads only when caller RLS can see the message", async () => {
  const filters: Array<[string, string]> = [];
  const client = {
    from(table: "admin_emails") {
      if (table !== "admin_emails") throw new Error("Unexpected table");
      return {
        select(columns: "id") {
          if (columns !== "id") throw new Error("Unexpected selected columns");
          return {
            eq(column: string, value: string) {
              filters.push([column, value]);
              return this;
            },
            async maybeSingle() {
              return { data: { id: "visible-row" }, error: null };
            },
          };
        },
      };
    },
  };

  const allowed = await canReadResendMessage(client, "resend-message-123");
  if (!allowed) throw new Error("Expected visible mailbox message to be allowed");
  if (JSON.stringify(filters) !== JSON.stringify([["source", "resend"], ["external_ref", "resend-message-123"]])) {
    throw new Error("Authorization lookup must be restricted to the exact Resend message");
  }
});

Deno.test("denies Resend message reads when caller RLS hides the message", async () => {
  const client = {
    from() {
      return {
        select() {
          return {
            eq() { return this; },
            async maybeSingle() { return { data: null, error: null }; },
          };
        },
      };
    },
  };

  const allowed = await canReadResendMessage(client, "message-in-an-unassigned-mailbox");
  if (allowed) throw new Error("Expected an RLS-hidden message to be denied");
});
