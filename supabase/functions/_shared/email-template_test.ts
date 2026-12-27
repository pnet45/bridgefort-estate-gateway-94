import { bridgefortEmail } from "./email-template.ts";

Deno.test("shared email template includes the new centered Bridgefort logo", () => {
  const html = bridgefortEmail("<p>Test message</p>");
  if (!html.includes('src="https://www.bridgeforthomes.com/images/bridgefort-logo-2027.webp"')) {
    throw new Error("New Bridgefort logo is missing from the shared email header");
  }
  if (!html.includes("max-width:260px") || !html.includes("text-align:center")) {
    throw new Error("The email logo must remain compact and centered");
  }
  if (!html.includes("BRINGING YOUR DREAMS HOME")) {
    throw new Error("The approved Bridgefort slogan is missing");
  }
  if (!html.includes(">Visit Bridgefort Homes<")) {
    throw new Error("The shared template should provide a clickable website CTA by default");
  }
  if (!html.includes("bf-message-card") || !html.includes("#d5a52a")) {
    throw new Error("The message card and gold brand accent are missing");
  }
});

Deno.test("shared email template keeps its default CTA for ordinary outgoing mail", () => {
  const html = bridgefortEmail("<p>Test message</p>");
  if (!html.includes(">Visit Bridgefort Homes<")) {
    throw new Error("The default call-to-action should remain enabled");
  }
});
