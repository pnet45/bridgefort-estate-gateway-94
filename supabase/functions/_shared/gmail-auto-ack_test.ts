import { isMissingGmailMessageError } from "./gmail-auto-ack.ts";

Deno.test("recognizes a Gmail messages.get 404 as a permanently missing message", () => {
  const error = new Error('Gmail API [404]: {"error":{"status":"NOT_FOUND","message":"Requested entity was not found."}}');
  if (!isMissingGmailMessageError(error)) {
    throw new Error("Expected Gmail message 404 to be classified as missing");
  }
});

Deno.test("does not classify quota and permission errors as missing messages", () => {
  for (const message of [
    "Gmail API [429]: User-rate limit exceeded",
    "Gmail API [403]: insufficientPermissions",
    "Network request failed",
  ]) {
    if (isMissingGmailMessageError(new Error(message))) {
      throw new Error(`Unexpected missing-message classification for: ${message}`);
    }
  }
});

Deno.test("does not classify an unrelated HTTP 404 as a Gmail message 404", () => {
  if (isMissingGmailMessageError(new Error("HTTP 404 from another service"))) {
    throw new Error("Expected unrelated 404 to remain a retryable/unknown error");
  }
});
