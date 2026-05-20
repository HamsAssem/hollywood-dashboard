# WhatsApp Cloud API — Dashboard Setup (Chatwoot-free)

Your dashboard now replaces Chatwoot end-to-end. Inbound messages hit the
dashboard webhook, staff responds from the Inbox UI, outbound goes straight
to Meta. The old n8n Chatwoot branch is retired.

## Endpoints added

| Route | Purpose |
|---|---|
| `GET  /api/whatsapp/webhook` | Meta webhook verification (echoes `hub.challenge`) |
| `POST /api/whatsapp/webhook` | Inbound messages + delivery statuses. HMAC-verified. |
| `POST /api/whatsapp/send` | Staff free-form reply (24h window). |
| `POST /api/whatsapp/template` | Send an approved template (conversation initiation). |
| `GET  /api/whatsapp/templates` | List approved templates (used by the UI picker). |
| `POST /api/shopify/webhook/order-created` | Shopify → auto-send `order_confirmation` template. HMAC-verified. |

`/api/inbox/approve` and `/api/inbox/send` were rewired to call the WhatsApp
client directly (no n8n hop).

## 1. Required env vars on Vercel

Settings → Environment Variables (Production + Preview + Development):

```
# WhatsApp
WHATSAPP_PHONE_NUMBER_ID=933851826476612
WHATSAPP_BUSINESS_ACCOUNT_ID=<numeric WABA id from Meta Business Manager>
WHATSAPP_ACCESS_TOKEN=<permanent / long-lived token>
WHATSAPP_WEBHOOK_VERIFY_TOKEN=<pick any random string — paste same one into Meta>
WHATSAPP_APP_SECRET=<Meta app secret — ONLY if you're direct with Meta>
WHATSAPP_API_VERSION=v21.0

# Shopify
SHOPIFY_API_SECRET=<Shopify custom app API secret — used to verify the order webhook>
```

**Can't get the App Secret?** That's fine for BSPs (360dialog, WATI, Gupshup, etc.).
Leave `WHATSAPP_APP_SECRET` blank — the webhook route detects this and skips
HMAC verification because the BSP is terminating TLS and auth itself. **If
you're direct with Meta, you must set it.**

## 2. Configure Meta Webhook

1. Meta for Developers → your app → **WhatsApp → Configuration**
2. **Callback URL** → `https://inbox-dashboard-bb.vercel.app/api/whatsapp/webhook`
3. **Verify token** → same value you set in `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
4. Click **Verify and save**. Meta will hit the URL with a GET; our route echoes
   `hub.challenge` when the token matches.
5. Under **Webhook fields → Subscribe** → enable `messages` (covers text,
   media, interactive replies, status updates).
6. Back at **WhatsApp → API Setup**, under your WABA → **Subscribed apps** →
   make sure your app is subscribed. Without this the webhook won't receive
   anything.

## 3. Configure Shopify Order Webhook

1. Shopify admin → **Settings → Notifications → Webhooks**
2. Click **Create webhook**:
   - Event: **Order creation**
   - Format: **JSON**
   - URL: `https://inbox-dashboard-bb.vercel.app/api/shopify/webhook/order-created`
   - Webhook API version: **2025-01**
3. Save. The secret used for HMAC is your Shopify custom app's API secret key
   (already in `SHOPIFY_API_SECRET`).

Once this fires, every new Shopify order will:
1. Look up (or create) a customer in `chat.customer_profiles` by phone
2. Open (or reuse) a `chat.conversations` row
3. Send the `order_confirmation` Meta template with `{first_name, order_name,
   total + currency}` as body params
4. Log the outbound message in `chat.messages` with `role=agent` so it shows
   up in the Inbox thread with a proper summary

The customer receives the template → taps "View Order" / "Choose Date" → the
inbound webhook catches it → `src/lib/whatsapp/stages.ts` runs the same
router your n8n flow had (View Order, Date picker, Time picker, Ask for
location, Thank You). **Zero Chatwoot involvement.**

## 4. Retire the old n8n flow

Your current flow (`BB — Telegram Support Bridge`) can be deleted or
archived. All of these nodes now live in the dashboard:

| n8n node | Replaced by |
|---|---|
| `Shopify - New Order` | Shopify webhook → `/api/shopify/webhook/order-created` |
| `Search Contact` / `Create New Contact` / `Contact Exists?` | `upsertCustomerByPhone()` in `src/lib/whatsapp/ingest.ts` |
| `Create Conversation (Existing|New)` | `upsertConversation()` |
| `Send Confirmation (Existing|New)` | `sendOrderConfirmationTemplate()` |
| `Main Webhook` (chatwoot-main) | `POST /api/whatsapp/webhook` |
| `Stage Router` + `Send Order Link` / `Send Date Options` / `Send Time Options` / `Ask for Location` / `Send Thank You` | `routeStage()` in `src/lib/whatsapp/stages.ts` |

Safe-delete order:
1. Point Shopify's "Order creation" webhook to the new URL first (above)
2. Confirm one real order flows through end-to-end (template received + thread visible in Inbox)
3. Delete / disable the n8n workflow
4. Revoke the Chatwoot API token (`pvizRvMgLaAur3NkEXtMd4Dc`)

## 5. How conversation initiation works now

Two paths:

**a) Automatic — Shopify order**
New order → `/api/shopify/webhook/order-created` → `order_confirmation`
template fires. Customer replies → thread lights up → staff can jump in.

**b) Manual — from the Inbox**
Click **+ Start conversation** (top-right of Inbox). Pick template, language,
fill variables, enter the customer's phone + name. Template goes out via
Meta Cloud API, conversation is created in Supabase, thread opens in the UI.
Use this for any initiation that isn't tied to an order (promo blast,
re-engagement after 24h, etc.).

## 6. Quick smoke test

Once env vars + webhooks are configured:

```bash
# 1. From your phone, WhatsApp "Hello" to BB's number
# 2. The Inbox should show the conversation within ~1 second via Supabase Realtime.
# 3. Reply from the composer → should land on your phone within 1-2 seconds.
# 4. Click "+ Start conversation" → enter a different number you control →
#    pick order_confirmation → fill variables → send. Template arrives.

# Or test the Shopify path:
# 5. Place a real order in beauty-bareg.net → template arrives at the
#    billing phone → tap "View Order" → order details message comes back
#    automatically (from stages.ts, no n8n).
```

If nothing arrives, check the Vercel deployment logs — every failure is
logged with `[wa webhook]`, `[wa status]`, or `[stage router]` prefixes.

## 7. What's not built yet

- **Delivery / read receipts in the UI** — the `statuses` payload is
  received and failed sends are logged, but we haven't added a checkmark in
  `ChatThread` yet. Straightforward next pass.
- **Media download** — inbound images/audio/video are recorded as media IDs;
  rendering the actual asset in the thread requires a Graph API call to
  `/media/{id}`. Also a small next pass.
- **Template creation** — you'll still create new templates in Meta Business
  Manager. Our `/api/whatsapp/templates` only *lists* approved ones.
