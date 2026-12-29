import { uniqueGmailAutoAckAccounts } from "./gmail-auto-ack.ts";

Deno.test("keeps only one mailbox token per shared Google account", () => {
  const first = {
    email: "admin@bridgeforthomes.com",
    google_account_email: "info.bridgeforthomes@gmail.com",
  };
  const alias = {
    email: "dpo@bridgeforthomes.com",
    google_account_email: "INFO.BRIDGEFORTHOMES@gmail.com",
  };
  const independent = {
    email: "sales@bridgeforthomes.com",
    google_account_email: "sales.team@gmail.com",
  };

  const result = uniqueGmailAutoAckAccounts([first, alias, independent]);
  if (result.length !== 2 || result[0] !== first || result[1] !== independent) {
    throw new Error("Expected one token per Google identity, preserving first-token order");
  }
});

Deno.test("falls back to mailbox email when Google identity is unavailable", () => {
  const first = { email: "admin@bridgeforthomes.com" };
  const duplicate = { email: "ADMIN@bridgeforthomes.com" };
  const result = uniqueGmailAutoAckAccounts([first, duplicate]);
  if (result.length !== 1 || result[0] !== first) {
    throw new Error("Expected case-insensitive mailbox identity deduplication");
  }
});
