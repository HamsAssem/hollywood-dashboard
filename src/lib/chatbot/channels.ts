/**
 * Multi-channel message sender — WhatsApp, Instagram, Facebook Messenger.
 * All use Meta's Graph API but with different endpoints and tokens.
 */

import { sendText, type ChannelCreds } from '@/lib/whatsapp/client'

const META_API_VERSION = 'v22.0'
const META_PAGE_TOKEN = process.env.META_PAGE_ACCESS_TOKEN ?? process.env.FACEBOOK_PAGE_TOKEN ?? ''
const INSTAGRAM_PAGE_ID = process.env.INSTAGRAM_PAGE_ID ?? ''

export type Channel = 'whatsapp' | 'instagram' | 'messenger'

interface SendResult {
  success: boolean
  externalId?: string
  error?: string
}

/**
 * Send a text message to the customer via the correct channel.
 */
export async function sendChannelMessage(
  channel: Channel,
  recipientId: string,
  text: string,
  channelCreds?: ChannelCreds,
): Promise<SendResult> {
  switch (channel) {
    case 'whatsapp':
      return sendWhatsApp(recipientId, text, channelCreds)
    case 'instagram':
      return sendInstagram(recipientId, text)
    case 'messenger':
      return sendMessenger(recipientId, text)
    default:
      return { success: false, error: `Unknown channel: ${channel}` }
  }
}

// ─── WhatsApp ────────────────────────────────────────────────────────────────

async function sendWhatsApp(phone: string, text: string, creds?: ChannelCreds): Promise<SendResult> {
  try {
    const result = await sendText(phone, text, undefined, creds)
    const externalId = result.messages?.[0]?.id ?? undefined
    return { success: true, externalId }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}

// ─── Instagram DMs ───────────────────────────────────────────────────────────

async function sendInstagram(recipientIgsid: string, text: string): Promise<SendResult> {
  if (!META_PAGE_TOKEN) {
    return { success: false, error: 'META_PAGE_ACCESS_TOKEN not configured' }
  }

  try {
    // Instagram uses the same Send API as Messenger but through the IG page
    const pageId = INSTAGRAM_PAGE_ID
    const url = `https://graph.facebook.com/${META_API_VERSION}/${pageId || 'me'}/messages`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: recipientIgsid },
        message: { text },
        access_token: META_PAGE_TOKEN,
      }),
    })

    const data = await res.json()
    if (!res.ok) {
      return { success: false, error: data.error?.message ?? JSON.stringify(data) }
    }

    return { success: true, externalId: data.message_id }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}

// ─── Facebook Messenger ──────────────────────────────────────────────────────

async function sendMessenger(recipientPsid: string, text: string): Promise<SendResult> {
  if (!META_PAGE_TOKEN) {
    return { success: false, error: 'META_PAGE_ACCESS_TOKEN not configured' }
  }

  try {
    const url = `https://graph.facebook.com/${META_API_VERSION}/me/messages`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: recipientPsid },
        message: { text },
        messaging_type: 'RESPONSE',
        access_token: META_PAGE_TOKEN,
      }),
    })

    const data = await res.json()
    if (!res.ok) {
      return { success: false, error: data.error?.message ?? JSON.stringify(data) }
    }

    return { success: true, externalId: data.message_id }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) }
  }
}
