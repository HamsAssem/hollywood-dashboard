/**
 * Beauty Bar Chatbot Brain — replaces the n8n chatbot flow.
 *
 * Architecture:
 *   Webhook (WA/IG/FB) → brain.processMessage() → AI Agent → Tools → Response → Channel Send
 *
 * Files:
 *   brain.ts        — Main orchestrator (load history → detect language → run AI → send response)
 *   language.ts     — Language detection (ar / franco / en)
 *   faq.ts          — 16 FAQ topics with hardcoded answers (embedded in system prompt)
 *   shopify-api.ts  — Shopify tools (product search, order tracking, offers, order creation)
 *   channels.ts     — Multi-channel sender (WhatsApp, Instagram DM, Facebook Messenger)
 *
 * Webhook routes:
 *   /api/whatsapp/webhook  — WhatsApp inbound (updated to use brain)
 *   /api/instagram/webhook — Instagram DM inbound (new)
 *   /api/messenger/webhook — Facebook Messenger inbound (new)
 *
 * Environment variables needed:
 *   ANTHROPIC_API_KEY          — Claude AI
 *   SHOPIFY_SHOP_DOMAIN        — Shopify store domain
 *   SHOPIFY_ADMIN_TOKEN        — Shopify Admin API token
 *   WHATSAPP_*                 — WhatsApp Cloud API credentials
 *   META_PAGE_ACCESS_TOKEN     — For Instagram DM + Messenger (Facebook Page token)
 *   INSTAGRAM_PAGE_ID          — Instagram page ID (optional)
 *   META_APP_SECRET            — For webhook signature verification
 */

export { processMessage, type BrainContext, type BrainResult } from './brain'
export { detectLanguage, type DetectedLanguage } from './language'
export { FAQ_TOPICS } from './faq'
