# Hollywood Dashboard

A focused command center for Hollywood Clinics with three views:

- **Campaigns** — WhatsApp broadcast campaigns + analytics
- **Inbox** — unified WhatsApp / Instagram / Messenger conversations
- **Appointments** — bookings created through chat (the underlying schema is reused from bb-dashboard's WhatsApp orders model — wire it to your appointments backend by mapping `delivery_date` → appointment date, `delivery_time` → appointment time, `delivery_location` → branch)

Cloned and stripped from `bb-dashboard/dashboard-web`. Themed with the Hollywood Clinics navy + gold palette.

## Getting started

```bash
npm install
cp .env.local.example .env.local   # then fill in real values
npm run dev
```

Open <http://localhost:3000>.

## Environment

`.env.local` ships empty. Required at minimum:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `META_APP_SECRET`, `META_VERIFY_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (if using the inbox)
- Shopify vars are kept available but only used if Hollywood Clinics has a Shopify store; otherwise leave blank and remove `/api/shopify/webhook` later.

## Tech

Next.js 16, React 19, TypeScript, Tailwind v4, Supabase, Anthropic SDK, Recharts, xlsx.

## Project structure

```
src/
  app/
    api/              # campaigns, inbox, instagram, messenger, settings, shopify/webhook, whatsapp
    layout.tsx        # html shell, metadata
    page.tsx          # mounts <Dashboard />
    globals.css       # theme tokens (navy/gold)
  components/
    dashboard/        # Dashboard.tsx (tab router), Header.tsx, TabBar.tsx
    tabs/             # CampaignsTab, InboxTab, AppointmentsTab + inbox/* subcomponents
    ui/               # ErrorBoundary (other UI primitives stripped — none of the 3 tabs use them)
  context/            # DateContext
  hooks/              # useInboxLive, useLiveRefresh, useRangeQuery, useSupabaseQuery
  lib/                # constants (incl. brand colors), supabase, shopify, chat/, chatbot/, whatsapp/
```
"# hollywood-dashboard" 
