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
  if (!html.includes(">Explore Our Properties<")) {
    throw new Error("The shared template should provide the property CTA by default");
  }
  if (!html.includes("bf-message-card") || !html.includes("#d5a52a")) {
    throw new Error("The message card and gold brand accent are missing");
  }
});

Deno.test("shared email template keeps its default CTA for ordinary outgoing mail", () => {
  const html = bridgefortEmail("<p>Test message</p>");
  if (!html.includes(">Explore Our Properties<")) {
    throw new Error("The default property call-to-action should remain enabled");
  }
});

Deno.test("default property CTA and website footer copy", () => {
  const html = bridgefortEmail("<p>Test message</p>");
  if (!html.includes('href="https://www.bridgeforthomes.com/properties"') || !html.includes(">Explore Our Properties<")) {
    throw new Error("Default CTA must link to the properties page");
  }
  if (!html.includes("For more information visit") || !html.includes('href="https://www.bridgeforthomes.com"')) {
    throw new Error("The requested clickable website footer line is missing");
  }
});

Deno.test("profile email can override the CTA with a login action", () => {
  const html = bridgefortEmail("<p>Welcome</p>", { ctaLabel: "Click to Login", ctaUrl: "https://www.bridgeforthomes.com/login" });
  if (!html.includes(">Click to Login<") || !html.includes('href="https://www.bridgeforthomes.com/login"')) {
    throw new Error("Profile CTA must link to login with the requested label");
  }
});
