# Bridgefort Travels — Booking.com Demand API v3.3

## Scope
The Travels page uses a server-side Booking.com Demand API v3.3 proxy for accommodation and attraction discovery. Booking.com remains the booking and payment destination. The website does not collect or store Booking.com credentials, live prices, availability, or reservation details.

The implementation uses `POST /accommodations/search`, `POST /accommodations/details`, and `POST /attractions/search`, plus the existing service-role-only `consume_travel_enquiry_rate_limit` RPC. It creates no database table or migration and never caches live prices or availability.

## Required Supabase Edge Function secrets
| Secret | Required | Purpose |
| --- | --- | --- |
| `BOOKING_DEMAND_API_KEY` | Yes | Booking.com Demand API bearer token |
| `BOOKING_AFFILIATE_ID` | Yes | Numeric Booking.com affiliate identifier |
| `BOOKING_DEMAND_BASE_URL` | No | Defaults to `https://demandapi.booking.com/3.3`; approved sandbox: `https://demandapi-sandbox.booking.com/3.3` |

Only set partner-issued credentials as Supabase Edge Function secrets. Never commit them to GitHub, Vercel, client code or browser storage.

## Runtime controls
- Public endpoint; JWT gateway verification is disabled, while the function enforces exact production apex/www origins, POST-only requests and JSON content type.
- Request size is rejected from Content-Length when possible and independently capped at 8 KB using a bounded streaming reader.
- Only the trusted `cf-connecting-ip` ingress header is accepted for rate limiting. Missing IP fails closed; caller-controlled `x-real-ip` and `x-forwarded-for` are ignored. The IP is HMACed before use in the existing 20-request/15-minute limiter.
- City IDs must be positive safe integers. Strict ISO calendar dates are validated before upstream requests.
- API base URL is restricted to official Booking.com Demand API v3.3 production/sandbox hosts.
- Responses use `Cache-Control: no-store`. Redirects accept HTTPS on exactly `booking.com` or `www.booking.com`, with no embedded credentials.

## Production readiness
1. Confirm Demand API v3.3 access and partner credentials.
2. Set `BOOKING_DEMAND_API_KEY` and `BOOKING_AFFILIATE_ID` as Supabase secrets.
3. Deploy `booking-demand-api` with `verify_jwt = false`.
4. Smoke-test accommodation and attraction search, affiliate attribution and rate limiting.
5. Do not enable live search until partner credentials are supplied and verified.

## API references
- [Demand API v3.3 overview](https://developers.booking.com/demand/docs/open-api/3.3/demand-api)
- [Accommodation search](https://developers.booking.com/demand/docs/open-api/3.3/demand-api/accommodations/accommodations/search)
- [Attraction search](https://developers.booking.com/demand/docs/open-api/3.3/demand-api/attractions/search)
