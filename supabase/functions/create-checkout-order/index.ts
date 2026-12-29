// Creates a checkout order with SERVER-COMPUTED prices.
// The browser may only say what is being bought; prices are always read from
// authoritative database records. This prevents a client from changing a
// property price before Paystack or Stripe is initialized.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { captureServerEvent, getPostHogDistinctId, getPostHogSessionId } from "../_shared/posthog.ts";

const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-posthog-distinct-id, x-posthog-session-id" };
const PLAN_RATES: Record<string, { months: number; rate: number }> = { outright: { months: 1, rate: 0 }, "1-3": { months: 3, rate: 0.05 }, "4-6": { months: 6, rate: 0.1 }, "7-12": { months: 12, rate: 0.15 } };
const AGROVEST_PRICING: Record<string, { price: number; unit: string; label: string }> = {
  food: { price: 800000, unit: 'plot', label: 'Food Crops Farming' },
  cash: { price: 1000000, unit: 'plot', label: 'Cash Crops Farming' },
  aquaculture: { price: 1000000, unit: 'pond', label: 'Aquaculture (Fish Farming)' },
  livestock: { price: 1000000, unit: 'pair', label: 'Livestock (Animal Rearing)' },
};
const DOC_FIELD_BY_NAME: Record<string, string> = { "Survey Plan": "survey_plan", "Deed of Assignment": "deed_of_assignment", "Plot Demarcation": "plot_demarcation", "Plot Maintenance Fee": "plot_maintenance_fee" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const authClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { global: { headers: { Authorization: authHeader } } });
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (claimsError || !claimsData?.claims) return json({ error: "Invalid authentication" }, 401);
    const userId = claimsData.claims.sub as string;
    const body = await req.json();
    const items = Array.isArray(body?.items) ? body.items : [];
    const planType = String(body?.plan_type ?? "outright");
    const monthsToPay = Math.max(1, Math.min(12, Number(body?.months_to_pay ?? 1) || 1));
    const customer = body?.customer ?? {};
    const bmcReferralCode = String(body?.bmc_referral_code ?? '').trim().toUpperCase();
    if (!items.length) return json({ error: "Cart is empty" }, 400);
    if (!PLAN_RATES[planType]) return json({ error: "Invalid payment plan" }, 400);
    const customerEmail = String(customer.email ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) return json({ error: "Invalid email" }, 400);
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

    // Enforce profile completion and account restrictions server-side. Browser
    // validation is only a convenience and can be bypassed by direct function calls.
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("profile_completed, profile_completion_percentage, account_locked")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) throw profileError;
    if (profile?.account_locked === true) {
      return json({ error: "Your account is currently restricted. Please contact support." }, 403);
    }
    const pricedItems: Array<Record<string, unknown>> = [];
    let principal = 0;
    let isDocumentationPurchase = false;

    // Documentation services have a lower profile threshold; other purchases
    // retain the existing full-profile requirement. Mixed carts stay restricted.
    const documentationOnly = items.every((item: any) => String(item?.property_type ?? "").startsWith("Documentation"));
    const profileAllowsCheckout = documentationOnly
      ? Number(profile?.profile_completion_percentage ?? 0) >= 50
      : profile?.profile_completed === true;
    if (!profile || !profileAllowsCheckout) {
      return json({
        error: documentationOnly
          ? "Complete at least 50% of your profile to access documentation services."
          : "Please complete your profile before placing an order.",
      }, 403);
    }

    for (const raw of items) {
      const quantity = Math.max(1, Math.min(50, Number(raw?.quantity ?? 1) || 1));
      const propertyId = String(raw?.property_id ?? "");
      const propertyType = String(raw?.property_type ?? "");
      const itemId = String(raw?.item_id ?? "");
      let unitPrice: number | null = null;
      let label = "";

      if (propertyType === "Agrovest") {
        const rawQuantity = Number(raw?.quantity ?? 1);
        if (!Number.isFinite(rawQuantity) || !Number.isInteger(rawQuantity) || rawQuantity < 1 || rawQuantity > 50) {
          return json({ error: "Agrovest quantity must be a whole number between 1 and 50" }, 400);
        }
        const agroKey = String(raw?.item_id ?? '').replace(/^agrovest-/, '').toLowerCase();
        const agro = AGROVEST_PRICING[agroKey];
        if (!agro) return json({ error: "Invalid Agrovest operation selected" }, 400);
        unitPrice = agro.price;
        label = `Bridgefort Agrovest Estate — ${agro.label}`;
      } else if (propertyType.startsWith("Documentation")) {
        isDocumentationPurchase = true;
        if (!UUID_RE.test(propertyId)) return json({ error: "Unknown documentation estate" }, 400);
        const { data: pricing } = await admin.from("estate_doc_pricing").select("survey_plan, deed_of_assignment, plot_demarcation, plot_maintenance_fee").eq("estate_id", propertyId).maybeSingle();
        const docTypeId = itemId.startsWith(`doc-${propertyId}-`) ? itemId.slice(`doc-${propertyId}-`.length) : null;
        if (docTypeId && UUID_RE.test(docTypeId)) {
          const { data: docType } = await admin.from("documentation_types").select("name, price").eq("id", docTypeId).maybeSingle();
          if (!docType) return json({ error: "Unknown documentation type" }, 400);
          const field = DOC_FIELD_BY_NAME[docType.name as string];
          unitPrice = Number((field && pricing ? (pricing as Record<string, number>)[field] : null) ?? docType.price ?? 0);
          label = String(docType.name);
        } else {
          const sum = pricing ? Number(pricing.survey_plan ?? 0) + Number(pricing.deed_of_assignment ?? 0) + Number(pricing.plot_demarcation ?? 0) + Number(pricing.plot_maintenance_fee ?? 0) : 0;
          if (sum <= 0) {
            const { data: allTypes } = await admin.from("documentation_types").select("price");
            unitPrice = (allTypes ?? []).reduce((t, d) => t + Number(d.price ?? 0), 0);
          } else unitPrice = sum;
          label = "Complete documentation bundle";
        }
      } else if (UUID_RE.test(propertyId)) {
        const { data: estate } = await admin.from("estate").select("name, actual_price, promo_price, prelaunch_price, is_sold_out").eq("id", propertyId).maybeSingle();
        if (estate) {
          if (estate.is_sold_out) return json({ error: `${estate.name} is sold out` }, 400);
          // Keep server-authoritative checkout pricing aligned with the public
          // property cards and detail pages: active promo, then pre-launch,
          // then the standard actual price. The browser never supplies a price.
          // Mirror the public property-card price rules exactly. A pre-launch
          // price is advertised only when both prelaunch_price and actual_price
          // exist; otherwise the public UI falls back to actual_price or
          // "Price on Request". Never charge a price the customer was not shown.
          if (estate.promo_price) {
            unitPrice = Number(estate.promo_price);
          } else if (estate.prelaunch_price && estate.actual_price) {
            unitPrice = Number(estate.prelaunch_price);
          } else if (estate.actual_price) {
            unitPrice = Number(estate.actual_price);
          } else {
            unitPrice = 0;
          }
          label = String(estate.name ?? "Estate plot");
        } else {
          // Listings use price_amount as the single authoritative sale price.
          const { data: listing } = await admin.from("listings").select("title, price_amount, price_currency, price_period, is_published, moderation_status").eq("id", propertyId).maybeSingle();
          if (!listing) return json({ error: "Unknown property in cart" }, 400);
          if (!listing.is_published || listing.moderation_status !== "approved") return json({ error: "This property is not currently available for payment" }, 400);
          if (String(listing.price_currency ?? "NGN") !== "NGN") return json({ error: "Unsupported property currency" }, 400);
          if (String(listing.price_period ?? "sale") !== "sale") return json({ error: "Only properties listed for sale can be purchased" }, 400);
          unitPrice = Number(listing.price_amount ?? 0);
          label = String(listing.title ?? "Listing");
        }
      } else return json({ error: "Unknown property in cart" }, 400);

      if (!unitPrice || unitPrice <= 0) return json({ error: "Price unavailable for an item in your cart" }, 400);
      principal += unitPrice * quantity;
      pricedItems.push({ plot_id: itemId, item_id: itemId, property_id: propertyId, property_type: propertyType, property_name: label, quantity, price: unitPrice, price_source: "server_authoritative", investment_unit: propertyType === 'Agrovest' ? (AGROVEST_PRICING[String(itemId).replace(/^agrovest-/, '').toLowerCase()]?.unit ?? 'unit') : undefined });
    }

    let bmcReferralCodeId: string | null = null;
    const hasAgrovest = pricedItems.some((item) => String(item.property_type ?? '') === 'Agrovest');
    const agrovestOnly = pricedItems.length > 0 && pricedItems.every((item) => String(item.property_type ?? '') === 'Agrovest');
    if (hasAgrovest && !agrovestOnly && bmcReferralCode) {
      return json({ error: "Homes and Agrovest items must be checked out separately when using a division referral link." }, 400);
    }
    const referralDivision = agrovestOnly ? 'agrovest' : 'homes';

    // A saved client-profile referral is the canonical direct referrer. A code
    // supplied at checkout may confirm that same BMC, but cannot replace it.
    const { data: priorAttributions, error: priorAttributionError } = await admin
      .from("bmc_division_referral_attributions")
      .select("referrer_user_id")
      .eq("referred_user_id", userId);
    if (priorAttributionError) throw priorAttributionError;
    const priorReferrers = Array.from(new Set((priorAttributions ?? []).map((row) => row.referrer_user_id).filter(Boolean)));
    if (hasAgrovest && !agrovestOnly && priorReferrers.length > 0) {
      return json({ error: "Homes and Agrovest items must be checked out separately when using your saved BMC referral." }, 400);
    }
    if (priorReferrers.length > 1) {
      return json({ error: "Your BMC referral history needs support review before checkout can be attributed." }, 409);
    }

    let savedReferral: { id: string } | null = null;
    if (priorReferrers.length === 1) {
      const savedReferrerId = String(priorReferrers[0]);
      const { data: canonicalIdentity, error: canonicalIdentityError } = await admin
        .from("bmc_identity_referral_codes")
        .select("referral_code")
        .eq("user_id", savedReferrerId)
        .eq("is_active", true)
        .maybeSingle();
      if (canonicalIdentityError) throw canonicalIdentityError;
      if (!canonicalIdentity) return json({ error: "Your saved BMC referral identity is inactive. Please contact support." }, 409);
      const { data: savedCode, error: savedCodeError } = await admin
        .from("bmc_division_referral_codes")
        .select("id")
        .eq("user_id", savedReferrerId)
        .eq("referral_code", canonicalIdentity.referral_code)
        .eq("division", referralDivision)
        .eq("is_active", true)
        .maybeSingle();
      if (savedCodeError) throw savedCodeError;
      if (!savedCode) return json({ error: "Your saved BMC referral cannot be verified for this business division. Please contact support." }, 409);
      savedReferral = savedCode;

      if (bmcReferralCode) {
        const { data: suppliedCode, error: suppliedCodeError } = await admin
          .from("bmc_division_referral_codes")
          .select("user_id")
          .eq("referral_code", bmcReferralCode)
          .eq("division", referralDivision)
          .eq("is_active", true)
          .maybeSingle();
        if (suppliedCodeError) throw suppliedCodeError;
        if (!suppliedCode || suppliedCode.user_id !== savedReferrerId) {
          return json({ error: "The referral code supplied at checkout does not match the BMC already linked to your profile." }, 409);
        }
      }
    } else if (bmcReferralCode) {
      return json({ error: "Link the BMC referral in your profile or register using the BMC referral link before checkout." }, 409);
    }

    bmcReferralCodeId = savedReferral?.id ?? null;


    const effectivePlan = isDocumentationPurchase ? "outright" : planType;
    const { months, rate } = PLAN_RATES[effectivePlan];
    const interestAmount = Math.round(principal * rate);
    const totalAmount = principal + interestAmount;
    const monthlyPayment = Math.ceil(totalAmount / months);
    const payAmount = effectivePlan === "outright" ? totalAmount : Math.min(totalAmount, monthlyPayment * monthsToPay);
    const reference = `PWAN_${Date.now()}_${userId}`;

    const { data: order, error: orderError } = await admin.from("orders").insert({ user_id: userId, customer_email: customerEmail, customer_name: String(customer.name ?? "").slice(0, 200), total_amount: payAmount, payment_reference: reference, payment_status: "pending", items: pricedItems, bmc_referral_code_id: bmcReferralCodeId }).select().single();
    if (orderError) return json({ error: "Failed to create order" }, 500);

    const { error: planError } = await admin.from("payments").insert({ user_id: userId, property_id: String(pricedItems[0]?.property_id ?? ""), plan_type: effectivePlan, months, principal_amount: principal, interest_percent: rate * 100, interest_amount: interestAmount, total_amount: totalAmount, amount_paid: 0, balance: totalAmount, status: "pending", reference });
    if (planError) console.warn("Payment plan row not created:", planError.message);

    for (const item of pricedItems) {
      if (String(item.property_type ?? "").startsWith("Documentation")) {
        const { error: docError } = await admin.from("estate_documentation_payments").insert({ user_id: userId, estate_id: String(item.property_id), amount: Number(item.price) * Number(item.quantity ?? 1), status: "pending", reference });
        if (docError) console.warn("Documentation payment row not created:", docError.message);
      }
    }

    await captureServerEvent(getPostHogDistinctId(req, userId), "checkout_order_created", {
      order_id: order.id,
      amount: payAmount,
      total_amount: totalAmount,
      currency: "NGN",
      payment_plan: effectivePlan,
      item_count: pricedItems.reduce((total, item) => total + Number(item.quantity ?? 0), 0),
      $session_id: getPostHogSessionId(req),
    });

    return json({ order_id: order.id, reference, pay_amount: payAmount, total_amount: totalAmount, principal_amount: principal, interest_amount: interestAmount, plan_type: effectivePlan, months });
  } catch (error) {
    console.error("create-checkout-order error:", error);
    return json({ error: "Failed to create order" }, 500);
  }
});