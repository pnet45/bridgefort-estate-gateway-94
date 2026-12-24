import {
  GmailReauthorizationRequired,
  getValidAccessToken,
} from "./gmail.ts";
import { assertEquals, assertInstanceOf, assertRejects } from "https://deno.land/std@0.190.0/testing/asserts.ts";

function mockSupabase() {
  const updates: Record<string, unknown>[] = [];
  const tokenRow = {
    id: "token-row-1",
    email: "dpo@bridgeforthomes.com",
    google_account_email: "info.bridgeforthomes@gmail.com",
    refresh_token: "test-refresh-token",
    access_token: "expired-access-token",
    expires_at: "2026-01-01T00:00:00.000Z",
  };
  const svc = {
    from(table: string) {
      if (table !== "gmail_oauth_tokens") throw new Error("Unexpected table");
      return {
        select() { return this; },
        eq() { return this; },
        ilike() { return this; },
        order() { return this; },
        async limit() { return { data: [tokenRow], error: null }; },
        update(values: Record<string, unknown>) {
          updates.push(values);
          const query = {
            calls: 0,
            eq() {
              this.calls += 1;
              return this.calls >= 2 ? Promise.resolve({ error: null }) : this;
            },
          };
          return query;
        },
      };
    },
  };
  return { svc, updates };
}

Deno.test("revoked Gmail refresh token is deactivated and requires reconnection", async () => {
  const previousFetch = globalThis.fetch;
  const previousClientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const previousClientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  Deno.env.set("GOOGLE_CLIENT_ID", "test-client-id");
  Deno.env.set("GOOGLE_CLIENT_SECRET", "test-client-secret");
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: "invalid_grant",
    error_description: "Bad Request",
  }), { status: 400, headers: { "Content-Type": "application/json" } });

  const { svc, updates } = mockSupabase();
  try {
    const error = await assertRejects(
      () => getValidAccessToken(svc, "dpo@bridgeforthomes.com", "info.bridgeforthomes@gmail.com", "mailbox-1"),
      GmailReauthorizationRequired,
    );
    assertInstanceOf(error, GmailReauthorizationRequired);
    assertEquals(updates.length, 1);
    assertEquals(updates[0]?.is_active, false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousClientId === undefined) Deno.env.delete("GOOGLE_CLIENT_ID");
    else Deno.env.set("GOOGLE_CLIENT_ID", previousClientId);
    if (previousClientSecret === undefined) Deno.env.delete("GOOGLE_CLIENT_SECRET");
    else Deno.env.set("GOOGLE_CLIENT_SECRET", previousClientSecret);
  }
});

Deno.test("temporary Google token endpoint errors do not deactivate a connection", async () => {
  const previousFetch = globalThis.fetch;
  const previousClientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const previousClientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  Deno.env.set("GOOGLE_CLIENT_ID", "test-client-id");
  Deno.env.set("GOOGLE_CLIENT_SECRET", "test-client-secret");
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: "temporarily_unavailable",
  }), { status: 503, headers: { "Content-Type": "application/json" } });

  const { svc, updates } = mockSupabase();
  try {
    await assertRejects(
      () => getValidAccessToken(svc, "dpo@bridgeforthomes.com", "info.bridgeforthomes@gmail.com", "mailbox-1"),
      Error,
      "Failed to refresh Gmail token [503]",
    );
    assertEquals(updates.length, 0);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousClientId === undefined) Deno.env.delete("GOOGLE_CLIENT_ID");
    else Deno.env.set("GOOGLE_CLIENT_ID", previousClientId);
    if (previousClientSecret === undefined) Deno.env.delete("GOOGLE_CLIENT_SECRET");
    else Deno.env.set("GOOGLE_CLIENT_SECRET", previousClientSecret);
  }
});
