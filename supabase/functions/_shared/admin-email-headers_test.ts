import { isSafeEmailHeaderValue, parseSenderMailbox } from "./admin-email-headers.ts";

Deno.test("parses plain and display-name sender mailboxes", () => {
  if (parseSenderMailbox("sender@bridgeforthomes.com") !== "sender@bridgeforthomes.com") {
    throw new Error("Expected plain mailbox address to parse");
  }
  if (parseSenderMailbox("Bridgefort Team <sales@bridgeforthomes.com>") !== "sales@bridgeforthomes.com") {
    throw new Error("Expected display-name mailbox address to parse");
  }
});

Deno.test("rejects malformed and header-injected sender identities", () => {
  if (parseSenderMailbox("Sales <sales@bridgeforthomes.com>\r\nBcc: victim@example.com") !== null) {
    throw new Error("Expected CRLF sender injection to be rejected");
  }
  if (parseSenderMailbox("not-an-email") !== null) throw new Error("Expected malformed sender to be rejected");
});

Deno.test("rejects CRLF in email header values", () => {
  if (!isSafeEmailHeaderValue("Quarterly update")) throw new Error("Normal subject should be accepted");
  if (isSafeEmailHeaderValue("Hello\r\nBcc: victim@example.com")) throw new Error("Header injection should be rejected");
});
