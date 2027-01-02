import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  isAllowedBookingOrigin,
  isPositiveSafeCityId,
  readBoundedBody,
  validateTravelPartnerSearch,
  type TravelPartnerSearchInput,
} from "../_shared/booking-demand.ts";

function response(req: Request, body: unknown, status = 200) {
  const origin = req.headers.get("origin");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (origin && isAllowedBookingOrigin(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, x-client-info, apikey, content-type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function rateLimitKey(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  const origin = req.headers.get("origin");
  if (!origin || !isAllowedBookingOrigin(origin)) return response(req, { error: "Origin not allowed" }, 403);
  if (req.method === "OPTIONS") return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    },
  });
  if (req.method !== "POST") return response(req, { error: "Method not allowed" }, 405);
  if (!(req.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return response(req, { error: "Content-Type must be application/json" }, 415);
  }

  const declaredLength = Number(req.headers.get("content-length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > 8_192) {
    return response(req, { error: "Search request is too large" }, 413);
  }

  let input: Record<string, unknown>;
  try {
    const boundedBody = await readBoundedBody(req, 8_192);
    const parsed: unknown = JSON.parse(new TextDecoder().decode(boundedBody));
    if (!isRecord(parsed)) return response(req, { error: "Invalid search request" }, 400);
    input = parsed;
  } catch {
    return response(req, { error: "Invalid JSON search request" }, 400);
  }

  const kind = input.kind;
  if (kind !== "accommodations" && kind !== "attractions") {
    return response(req, { error: "Unsupported travel search type" }, 400);
  }
  if (input.city !== undefined && !isPositiveSafeCityId(input.city)) {
    return response(req, { error: "Choose a valid destination city" }, 400);
  }
  const city = input.city === undefined ? undefined : input.city as number;
  const country = typeof input.country === "string" ? input.country.trim().toLowerCase() : "";
  const currency = typeof input.currency === "string" ? input.currency.trim().toUpperCase() : "";
  const searchInput: TravelPartnerSearchInput = {
    kind,
    ...(city !== undefined ? { city } : { country }),
    checkin: input.checkin as string,
    checkout: input.checkout as string,
    currency,
    bookerCountry: typeof input.bookerCountry === "string" ? input.bookerCountry.toLowerCase() : "ng",
    platform: input.platform === "mobile" ? "mobile" : "desktop",
    adults: Number(input.adults ?? 2),
    rooms: Number(input.rooms ?? 1),
  };
  const validationError = validateTravelPartnerSearch(searchInput);
  if (validationError) return response(req, { error: validationError }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("BOOKING_DEMAND_API_KEY");
  const affiliateId = Deno.env.get("BOOKING_AFFILIATE_ID");
  const apiBase = Deno.env.get("BOOKING_DEMAND_BASE_URL") || "https://demandapi.booking.com/3.3";
  if (!supabaseUrl || !serviceRoleKey || !apiKey || !affiliateId) {
    console.error("Booking.com Demand API configuration is incomplete");
    return response(req, { error: "Travel partner search is not configured yet" }, 503);
  }
  if (!/^\d+$/.test(affiliateId) || !/^https:\/\/demandapi(?:-sandbox)?\.booking\.com\/3\.3$/.test(apiBase)) {
    console.error("Booking.com Demand API configuration failed validation");
    return response(req, { error: "Travel partner configuration is invalid" }, 503);
  }

  // Trust only the ingress-provided Cloudflare client IP; fail closed if unavailable.
  const clientIp = req.headers.get("cf-connecting-ip");
  if (!clientIp?.trim() || clientIp.length > 80) {
    console.error("Booking.com search could not identify the requesting client IP for rate limiting");
    return response(req, { error: "Travel search is temporarily unavailable" }, 503);
  }
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const rateKey = await rateLimitKey(serviceRoleKey, `booking-demand:${clientIp.trim().slice(0, 128)}`);
  const { data: rateAllowed, error: rateError } = await supabase.rpc("consume_travel_enquiry_rate_limit", {
    _client_key: rateKey,
    _window_seconds: 900,
    _max_requests: 20,
  });
  if (rateError) {
    console.error("Booking.com search rate-limit check failed", rateError.message);
    return response(req, { error: "Travel search is temporarily unavailable" }, 503);
  }
  if (rateAllowed !== true) return response(req, { error: "Too many searches. Please try again in 15 minutes." }, 429);

  let payload: Record<string, unknown>;
  let endpoint: string;
  if (kind === "accommodations") {
    payload = {
      booker: {
        country: searchInput.bookerCountry || "ng",
        platform: searchInput.platform || "desktop",
      },
      checkin: searchInput.checkin,
      checkout: searchInput.checkout,
      currency,
      guests: {
        number_of_adults: searchInput.adults,
        number_of_rooms: searchInput.rooms,
      },
      rows: 20,
      ...(city !== undefined ? { city } : { country }),
      extras: ["products", "extra_charges"],
    };
    endpoint = "/accommodations/search";
  } else {
    payload = {
      currency,
      dates: { start_date: searchInput.checkin, end_date: searchInput.checkout },
      rows: 20,
      sort: { by: "most_popular" },
      ...(city !== undefined ? { cities: [city] } : { countries: [country] }),
    };
    endpoint = "/attractions/search";
  }

  try {
    const upstream = await fetch(`${apiBase}${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "X-Affiliate-Id": affiliateId,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
    });
    const result = await upstream.json().catch(() => null);
    if (!upstream.ok) {
      console.warn("Booking.com Demand API returned non-success status", {
        endpoint,
        status: upstream.status,
      });
      return response(req, {
        error: upstream.status === 429
          ? "Travel search is busy. Please try again shortly."
          : "Travel search is temporarily unavailable.",
      }, upstream.status === 429 ? 429 : 502);
    }
    if (!isRecord(result) || !Array.isArray(result.data)) {
      console.error("Booking.com Demand API returned an unexpected response shape");
      return response(req, { error: "Travel search returned an unexpected response" }, 502);
    }

    let data = result.data;
    if (kind === "accommodations" && data.length > 0) {
      const accommodationIds = data
        .map((item) => isRecord(item) ? Number(item.id) : NaN)
        .filter((id) => Number.isSafeInteger(id) && id > 0)
        .slice(0, 20);
      if (accommodationIds.length > 0) {
        try {
          const detailsResponse = await fetch(`${apiBase}/accommodations/details`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "X-Affiliate-Id": affiliateId,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              accommodations: accommodationIds,
              extras: ["description", "photos", "facilities", "policies"],
              languages: ["en-gb"],
              rows: Math.max(10, Math.ceil(accommodationIds.length / 10) * 10),
            }),
            signal: AbortSignal.timeout(12_000),
          });
          const detailsResult = await detailsResponse.json().catch(() => null);
          if (detailsResponse.ok && isRecord(detailsResult) && Array.isArray(detailsResult.data)) {
            const detailsById = new Map<number, unknown>(
              detailsResult.data
                .filter(isRecord)
                .map((item) => [Number(item.id), item] as [number, unknown]),
            );
            data = data.map((item) => isRecord(item)
              ? { ...item, details: detailsById.get(Number(item.id)) ?? null }
              : item);
          } else {
            console.warn("Booking.com accommodation details were unavailable", { status: detailsResponse.status });
          }
        } catch (detailsError) {
          console.warn("Booking.com accommodation details request failed", detailsError instanceof Error ? detailsError.message : "unknown error");
        }
      }
    }

    return response(req, {
      kind,
      data,
      metadata: isRecord(result.metadata) ? result.metadata : {},
      request_id: typeof result.request_id === "string" ? result.request_id : null,
    });
  } catch (error) {
    console.error("Booking.com Demand API request failed", error instanceof Error ? error.message : "unknown error");
    return response(req, { error: "Travel search is temporarily unavailable. Please try again." }, 502);
  }
});