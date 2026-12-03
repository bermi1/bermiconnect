# API notes for the frontend (new / changed endpoints)

Base `/v1`. Success: `{ "data": ..., "meta"?: ... }`. Error: `{ "error": { "code", "message", "details"? } }`.
Dashboard routes accept the JWT (`Authorization: Bearer <jwt>`) or a live API key. Money is TZS, numbers (not strings).
White-label: no response ever names the upstream carrier. Do not show vendor names in the UI either.

## Text rule (ASCII / 160)
Only plain ASCII is delivered; anything else is transliterated or removed. 1 SMS = 160 characters of the cleaned text.
`segments = max(1, ceil(len(cleaned) / 160))`. `encoding` is always `"GSM7"` (kept for compatibility).

`POST /sms/segments` (no auth) `{ "message": "Habari \u{1F600}" }` ->
```json
{ "data": { "encoding": "GSM7", "length": 7, "segments": 1, "per_segment": 160, "remaining": 153, "removed": ["\u{1F600}"], "cost_tzs": 18 } }
```

## Buy SMS

`GET /wallet/packages` ->
```json
{ "data": {
  "price_per_sms_tzs": 18,
  "min_sms": 100,
  "tiers": [ { "min_sms": 1, "price_tzs": 18 } ],
  "packages": [
    { "sms": 500,   "price_per_sms_tzs": 18, "amount_tzs": 9000,   "credit_tzs": 9000,   "bonus_tzs": 0 },
    { "sms": 2000,  "price_per_sms_tzs": 18, "amount_tzs": 36000,  "credit_tzs": 36000,  "bonus_tzs": 0 },
    { "sms": 10000, "price_per_sms_tzs": 18, "amount_tzs": 180000, "credit_tzs": 180000, "bonus_tzs": 0 }
  ],
  "methods": [
    { "id": "mpesa", "label": "M-Pesa", "kind": "mobile" },
    { "id": "airtel", "label": "Airtel Money", "kind": "mobile" },
    { "id": "mixx", "label": "Mixx by Yas", "kind": "mobile" },
    { "id": "halopesa", "label": "HaloPesa", "kind": "mobile" },
    { "id": "tpesa", "label": "T-Pesa", "kind": "mobile" },
    { "id": "card", "label": "Visa / Mastercard", "kind": "card" }
  ],
  "sandbox": true
} }
```
Packages come from `SMS_PACKAGES` (default `500,2000,10000`), tiers from `SMS_PRICE_TIERS` (e.g. `1:18,10000:16`).
A volume discount shows as `bonus_tzs` (wallet always gets `sms x 18`).

`POST /wallet/quote` `{ "sms": 3500 }` -> `{ "data": { "sms": 3500, "price_per_sms_tzs": 18, "amount_tzs": 63000, "credit_tzs": 63000, "bonus_tzs": 0 } }` (custom amount calculator).

`POST /wallet/buy` `{ "sms": 2000, "method": "mpesa", "phone": "0754123456" }` -> 201 `Payment`.
- `sms`: integer 100 .. 2,000,000 (any custom number).
- `method`: `mpesa | airtel | mixx | halopesa | tpesa | card`. `phone` is required for mobile methods (any TZ format).
- Errors: 400 `validation_error` (bad sms / phone), 503 `payments_not_configured` (live provider not connected).

`Payment`:
```json
{ "id": "uuid", "reference": "BC-LZ3K9-1A2B", "sandbox": true, "method": "mpesa", "phone": "+255754123456",
  "sms_count": 2000, "amount_tzs": 36000, "credit_tzs": 36000,
  "status": "pending",            // pending | completed | failed | cancelled
  "checkout_url": null,           // card on a live gateway: open this URL
  "instructions": "Check your phone +255754123456: approve the payment of TZS 36,000 and enter your PIN. ...",
  "failure_reason": null, "created_at": "...", "completed_at": null,
  "balance_tzs": 1500 }           // current wallet balance (on buy and on status)
```

`GET /wallet/payments/:id` -> `Payment` (poll every 2 s while `status == "pending"`, stop on completed/failed).
Sandbox: card completes at once; mobile completes about 4 s after start (`PAYMENT_SANDBOX_CONFIRM_MS`).
Sandbox test: a phone ending in `0000` ends `failed` with `failure_reason: "Payment declined (sandbox test number)"`.

`GET /wallet/payments` -> `Payment[]` (latest 20, without `balance_tzs`).

`POST /payments/webhook/:provider` - gateway callback, server to server, not for the UI.
Sandbox body `{ "reference": "BC-...", "status": "completed" | "failed", "reason"? }`.

## Sender names

`POST /sender-ids` `{ "name": "SHULEYETU", "purpose": "Fees and results for parents", "sample_message": "Habari mzazi, ..." }` -> 201 `SenderId`.
- `name` 3-11 chars, letters/digits/space/`.`/`-`/`&`, at least one letter; stored upper-case.
- 409 `conflict` if already requested or if it is the default (`BERMI`).
- The request is forwarded for network approval immediately; status is synced every 10 min.

`SenderId`: `{ "id", "name", "purpose", "sample_message", "status": "pending" | "approved" | "rejected", "synced_at", "created_at" }`

`GET /sender-ids?status=` -> `SenderId[]`, `meta: { page, per_page, total, default_sender_id: "BERMI" }`.
`GET /sender-ids/:id`, `PATCH /sender-ids/:id` (renaming resets to pending and re-submits), `DELETE /sender-ids/:id` (204).

## Health (public)

`GET /health` -> 200 (503 if db/redis down)
```json
{ "data": { "ok": true, "db": true, "redis": true, "upstream": "ok" } }   // upstream: ok | down | unknown
```

## Admin (JWT of a user listed in ADMIN_EMAILS)

`GET /admin/upstream` ->
```json
{ "data": {
  "route": "smpp",                  // smpp | http | log
  "upstream": "ok",                 // ok | down | unknown
  "api_configured": true,
  "default_sender_id": "BERMI",
  "balance": { "available": false, "note": "Upstream balance API not documented yet (adapter pending)." },
  "sender_sync": { "at": "...", "ok": true, "upstream": 12, "updated": 1, "registered": 0, "error": null },
  "sender_counts": { "pending": 2, "approved": 5 },
  "sender_errors": [ { "id", "name", "sync_error", "account_name" } ]
} }
```
`GET /admin/upstream/balance` -> `{ "data": { "available": false, "note": "..." } }` (or `{ "available": true, "credits": 1234 }` later).
`POST /admin/upstream/sync-senders` ("Sync now") -> `{ "data": { "at", "ok", "upstream", "updated", "registered", "error"? } }`.
`GET /admin/sender-ids?status=` rows add `upstream_status` (requested | approved | declined | null), `sync_error`, `account_id`, `account_name`.
`POST /admin/sender-ids/:id/approve` and `/reject` -> `SenderId` (manual override).

Renamed in this round: `/admin/textify` -> `/admin/upstream`, `/admin/textify/sync-senders` -> `/admin/upstream/sync-senders`,
`/inbound/textify` -> `/inbound/upstream` (internal). Health no longer returns `smpp` or `provider`; customer `SenderId` no longer returns `textify_status`;
`Payment` and `/wallet/packages` return `sandbox` (boolean) instead of `provider`.
