import { assertEquals, assertMatch } from "https://deno.land/std@0.190.0/testing/asserts.ts";
import {
  appendMarketingUnsubscribe,
  buildMarketingUnsubscribeUrl,
  createMarketingUnsubscribeToken,
  marketingUnsubscribeHeaders,
  marketingUnsubscribeText,
} from "./marketing-email.ts";

Deno.test("creates a high-entropy URL-safe token and stores only its SHA-256 hash", async () => {
  const { token, tokenHash } = await createMarketingUnsubscribeToken();
  assertMatch(token, /^[A-Za-z0-9_-]{40,60}$/);
  assertMatch(tokenHash, /^[a-f0-9]{64}$/);
  assertEquals(token.includes("="), false);
});

Deno.test("builds the unsubscribe endpoint on the Supabase project URL", () => {
  assertEquals(
    buildMarketingUnsubscribeUrl("https://project.supabase.co/", "a_b-c"),
    "https://project.supabase.co/functions/v1/marketing-unsubscribe?token=a_b-c",
  );
});

Deno.test("appends one unsubscribe link after the branded email footer", () => {
  const html = "<html><body><table><tr><td>Bridgefort footer</td></tr></table></body></html>";
  const result = appendMarketingUnsubscribe(html, "https://project.supabase.co/unsubscribe?token=abc");
  assertEquals(result.indexOf("Bridgefort footer") < result.indexOf("Unsubscribe from marketing emails"), true);
  assertEquals((result.match(/data-bridgefort-unsubscribe="true"/g) || []).length, 1);
  assertEquals(appendMarketingUnsubscribe(result, "https://project.supabase.co/unsubscribe?token=abc"), result);
});

Deno.test("adds RFC 8058 one-click headers and a plain-text unsubscribe destination", () => {
  const url = "https://project.supabase.co/functions/v1/marketing-unsubscribe?token=abc";
  assertEquals(marketingUnsubscribeHeaders(url)["List-Unsubscribe"], `<${url}>`);
  assertEquals(marketingUnsubscribeHeaders(url)["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assertMatch(marketingUnsubscribeText(url), /Unsubscribe: https:\/\//);
});
