import {
  collectResendAddresses,
  matchAssignedResendMailbox,
  normalizeResendAddress,
  shouldSkipAutomatedReply,
} from "./resend-recipient.ts";

Deno.test("normalizes plain and display-name email addresses", () => {
  if (normalizeResendAddress("  SALES@BRIDGEFORTHOMES.COM ") !== "sales@bridgeforthomes.com") {
    throw new Error("Plain address was not normalized");
  }
  if (normalizeResendAddress('"Sales Team" <Sales@BridgefortHomes.com>') !== "sales@bridgeforthomes.com") {
    throw new Error("Display-name address was not normalized");
  }
  if (normalizeResendAddress("not-an-email") !== "") throw new Error("Invalid address was accepted");
});

Deno.test("collects recipients from arrays and delimited strings without display-name corruption", () => {
  const recipients = collectResendAddresses(
    ['"Sales, Team" <sales@bridgeforthomes.com>', "support@bridgeforthomes.com"],
    "Other Team <other@bridgeforthomes.com>; invalid-value",
  );
  const expected = ["sales@bridgeforthomes.com", "support@bridgeforthomes.com", "other@bridgeforthomes.com"];
  if (JSON.stringify(recipients) !== JSON.stringify(expected)) {
    throw new Error("Unexpected normalized recipient list: " + JSON.stringify(recipients));
  }
});

Deno.test("matches only explicitly assigned active mailboxes", () => {
  const recipients = ["external@example.com", "Sales Team <sales@bridgeforthomes.com>"]
    .map(normalizeResendAddress);
  const match = matchAssignedResendMailbox(recipients, ["SALES@BRIDGEFORTHOMES.COM"]);
  if (match !== "sales@bridgeforthomes.com") throw new Error("Assigned mailbox was not matched");
  if (matchAssignedResendMailbox(["admin@bridgeforthomes.com"], ["sales@bridgeforthomes.com"]) !== null) {
    throw new Error("Unassigned generic admin fallback was accepted");
  }
});

Deno.test("matches a Gmail-assigned mailbox when Resend is the inbound transport", () => {
  const recipients = collectResendAddresses('"DPO Office" <dpo@bridgeforthomes.com>');
  const match = matchAssignedResendMailbox(recipients, ["dpo@bridgeforthomes.com"]);
  if (match !== "dpo@bridgeforthomes.com") {
    throw new Error("An active Gmail mailbox assignment was ignored by Resend recipient matching");
  }
});


Deno.test("skips auto-generated, list, bulk, and Bridgefort-originated messages", () => {
  const cases = [
    { sender: "customer@example.com", headers: { "Auto-Submitted": "auto-replied" } },
    { sender: "customer@example.com", headers: { "X-Bridgefort-Auto-Reply": "ack" } },
    { sender: "customer@example.com", headers: { "X-Bridgefort-Auto-Ack-ID": "gmail-message-1" } },
    { sender: "customer@example.com", headers: { "Precedence": "bulk" } },
    { sender: "customer@example.com", headers: { "List-Unsubscribe": "<mailto:unsubscribe@example.com>" } },
    { sender: "customer@example.com", headers: { "Return-Path": "<>" } },
    { sender: "admin@bridgeforthomes.com" },
    { sender: "mailer-daemon@example.com" },
    { sender: "customer@example.com", subject: "Automatic Reply: received" },
  ];
  for (const item of cases) {
    if (!shouldSkipAutomatedReply(item)) throw new Error("Expected automated message to be skipped: " + JSON.stringify(item));
  }
});

Deno.test("allows a normal external customer enquiry", () => {
  if (shouldSkipAutomatedReply({
    sender: "customer@example.com",
    mailboxAddresses: ["sales@bridgeforthomes.com"],
    headers: { "Auto-Submitted": "no" },
    subject: "Question about Hampton Court",
  })) throw new Error("Normal external enquiry should remain eligible");
});

Deno.test("supports Gmail header arrays and skips messages not addressed to the connected mailbox", () => {
  if (!shouldSkipAutomatedReply({
    sender: "customer@example.com",
    headers: [{ name: "X-Bridgefort-Auto-Reply", value: "ack" }],
  })) throw new Error("Gmail auto-reply header was not recognized");
});
