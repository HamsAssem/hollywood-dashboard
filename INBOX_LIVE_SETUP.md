# Inbox — Live Mode Setup

The Inbox tab is now wired end-to-end. By default it pulls conversations,
messages, customers, and daily stats from Supabase (`chat.*` schema) and
subscribes to realtime so new messages appear instantly without a page reload.

## What got built

### API routes (server-side, use service role — bypass RLS)

| Method | Route                                | Purpose                                                        |
| ------ | ------------------------------------ | -------------------------------------------------------------- |
| GET    | `/api/inbox/conversations`           | List conversations + joined customer + last message + pending review count |
| GET    | `/api/inbox/messages?conversation_id=` | Full message history for a thread                           |
| GET    | `/api/inbox/customer?customer_id=`   | Full customer profile (tags, notes, LTV)                       |
| PATCH  | `/api/inbox/customer`                | Add/remove tag, save staff note                                |
| POST   | `/api/inbox/approve`                 | Approve (and optionally edit) a drafted agent reply — marks it reviewed, sent, and fires the send webhook |
| POST   | `/api/inbox/take-over`               | Escalate — human takes over, pending drafts are cancelled, system note dropped in thread |
| POST   | `/api/inbox/send`                    | Staff composes and ships a reply directly                      |
| GET    | `/api/inbox/stats`                   | Headline numbers for today (handled / auto-sent / cost / edited drafts / pending / escalated) |

### Client

- `src/hooks/useInboxLive.ts` — single source of truth for the Inbox UI. Fetches, subscribes to `chat.messages` + `chat.conversations` realtime, debounces refetches, exposes `approve` / `takeOver` / `sendMessage` / `addTag` / `setNotes`.
- `InboxTab.tsx` now consumes the hook. If the API is unreachable (e.g. env not configured), it **transparently falls back to mock data** with a visible "connect Supabase" banner so the UI never breaks.
- `ChatThread` supports inline draft editing, a staff composer (⌘/Ctrl+Enter to send), media attachments, and a system-note bubble for takeovers.
- `ConversationList` adds search, per-bucket counts, pending-draft badges.
- `CustomerPanel` lets staff add tags and save internal notes live.

## Env vars required

Add to `.env.local`:

```
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...          # used by the browser realtime subscription
SUPABASE_SERVICE_ROLE_KEY=...              # used server-side in /api/inbox/*

# Where outbound replies are shipped (WhatsApp / Instagram via n8n).
# Defaults to the existing n8n host if unset.
N8N_SEND_MESSAGE_WEBHOOK=https://n8n.srv1155688.hstgr.cloud/webhook/bb-inbox-send
```

The service role key is **required** because the `chat.*` schema has RLS
enabled with no public policies — every API route here runs server-side with
`db: { schema: 'chat' }` on the service-role client.

## Supabase prerequisites

1. Run the migrations in `supabase/migrations/chat/` in order (001 → 006). They
   create the `chat` schema, customer/conversation/message tables, RAG
   knowledge, products, and orders. Migration 003 also **enables realtime
   replication** on `chat.messages` and `chat.conversations`, which is what
   `useInboxLive` subscribes to.
2. Verify realtime publication exists (one-time check in SQL editor):

   ```sql
   select * from pg_publication_tables where pubname = 'supabase_realtime';
   ```

   You should see `chat.messages` and `chat.conversations` in the list.

## n8n — the send webhook

A new n8n workflow is needed to actually ship approved messages to WhatsApp /
Instagram. The route `/api/inbox/approve` and `/api/inbox/send` both POST this
shape:

```json
{
  "message_id": "<uuid>",
  "conversation_id": "<uuid>",
  "content": "final reply text",
  "channel": "whatsapp|instagram",  // only on /send
  "source": "dashboard-approve|dashboard-staff-send"
}
```

Suggested n8n flow (next to the existing `bb-*` flows):

1. **Webhook** trigger at `bb-inbox-send`
2. **Supabase → Get row** from `chat.conversations` by `conversation_id` to
   recover the customer phone / IG thread id + channel
3. **Switch** on `channel`
   - WhatsApp → WA Cloud API "messages" node, `to = customer.phone`
   - Instagram → IG Graph API `send_message`
4. **Supabase → Update** `chat.messages` set `external_message_id` from the
   provider response (so the dashboard can later show "delivered"/"read")
5. On failure, Supabase → Update `chat.messages` set `error = <provider error>`
   and `was_sent = false`

A receive workflow already feeds `chat.messages` for inbound customer
messages — the Inbox will pick those up via realtime automatically.

## Suggested future enhancements (not yet built)

1. **Read receipts / delivery state** — wire the WA/IG webhook that fires on
   status updates to update `chat.messages.external_message_id` → expose a
   check-mark in `ChatThread`.
2. **Optimistic UI** — queue the staff reply locally before the API returns so
   the composer feels instant.
3. **Keyboard navigation** — `j/k` to move between conversations, `a` to
   approve the top draft, `e` to edit, `t` to take over.
4. **Bulk approve** for high-confidence drafts sharing the same intent.
5. **Snooze / schedule-send** — add `sent_at` scheduling + a small worker that
   fires them when due.
6. **Saved replies / macros** — a small `chat.macros` table plus a picker in
   the composer.
7. **SLA timer** — surface "time since last customer message" on each row and
   color-flip at thresholds (e.g. 5 min amber, 15 min red).
8. **Agent performance** — a daily roll-up materialized view
   (`chat.agent_stats_daily`) that `InboxTab` and a Summary card can read for
   "auto-send rate", "avg edit distance", "cost per handled conversation".
9. **Auth + staff identity** — pass `staff_id` through from Supabase Auth so
   `reviewed_by_staff` and `assigned_staff_id` are accurate (today they're
   nullable).
10. **CSAT follow-up** — on resolve, fire a 24h delayed webhook that sends a
    1-click rating prompt; land replies in `chat.csat_ratings`.

## Quick smoke test

```bash
# 1. Install & run
npm install
npm run dev

# 2. Seed a single conversation (SQL editor)
insert into chat.customer_profiles (phone, name)
  values ('+201000000000', 'Test User') returning id;
insert into chat.conversations (customer_id, channel, status)
  values ('<id-from-above>', 'whatsapp', 'active') returning id;
insert into chat.messages (conversation_id, customer_id, role, content)
  values ('<conv-id>', '<cust-id>', 'customer', 'hello');

# 3. Open the Inbox tab — the message should appear within ~1s via realtime.
# 4. The /api/chat agent (existing) will draft a reply. `requires_review` drafts
#    show the "Approve & Send" bar. Click it → n8n send webhook fires.
```
