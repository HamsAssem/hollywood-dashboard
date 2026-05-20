// Shared helpers for writing WhatsApp activity into chat.*.
// Called from both the Meta inbound webhook and the Shopify order webhook.

import { getChatServerClient } from '@/lib/chat/supabase-server'
import { normalisePhone } from './client'

export interface UpsertCustomerInput {
  phone: string
  name?: string | null
  igHandle?: string | null
  email?: string | null
}

export async function upsertCustomerByPhone(
  input: UpsertCustomerInput,
): Promise<{ id: string }> {
  const phone = normalisePhone(input.phone)
  if (!phone) throw new Error('phone is required to upsert customer')

  const supabase = getChatServerClient()
  const { data: existing } = await supabase
    .from('customer_profiles')
    .select('id, name')
    .eq('phone', phone)
    .maybeSingle()
  if (existing?.id) {
    // Fill name if we have one and DB doesn't
    if (!existing.name && input.name) {
      await supabase
        .from('customer_profiles')
        .update({ name: input.name, last_seen_at: new Date().toISOString() })
        .eq('id', existing.id)
    } else {
      await supabase
        .from('customer_profiles')
        .update({ last_seen_at: new Date().toISOString() })
        .eq('id', existing.id)
    }
    return { id: existing.id }
  }

  const { data: created, error } = await supabase
    .from('customer_profiles')
    .insert({
      phone,
      name: input.name ?? null,
      ig_handle: input.igHandle ?? null,
      email: input.email ?? null,
    })
    .select('id')
    .single()
  if (error || !created) throw error ?? new Error('failed to create customer')
  return { id: created.id }
}

export async function upsertConversation(
  customerId: string,
  channel: 'whatsapp' | 'instagram' = 'whatsapp',
  channelThreadId?: string,
  waChannelId?: string,
): Promise<{ id: string }> {
  const supabase = getChatServerClient()

  // When a wa_channel_id is given, first try exact match, then claim any
  // legacy conversation (wa_channel_id IS NULL) for this channel so we
  // don't create duplicates for existing customers.
  const baseFilter = supabase
    .from('conversations')
    .select('id, wa_channel_id')
    .eq('customer_id', customerId)
    .eq('channel', channel)
    .in('status', ['active', 'idle', 'escalated'])
    .order('last_message_at', { ascending: false })
    .limit(1)

  if (waChannelId) {
    // Try exact channel match first
    const { data: exact } = await supabase
      .from('conversations')
      .select('id')
      .eq('customer_id', customerId)
      .eq('channel', channel)
      .eq('wa_channel_id', waChannelId)
      .in('status', ['active', 'idle', 'escalated'])
      .order('last_message_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (exact?.id) return { id: exact.id }

    // Claim a legacy conversation (no channel assigned yet) for this channel
    const { data: legacy } = await supabase
      .from('conversations')
      .select('id')
      .eq('customer_id', customerId)
      .eq('channel', channel)
      .is('wa_channel_id', null)
      .in('status', ['active', 'idle', 'escalated'])
      .order('last_message_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (legacy?.id) {
      await supabase
        .from('conversations')
        .update({ wa_channel_id: waChannelId })
        .eq('id', legacy.id)
      return { id: legacy.id }
    }

    // Fallback: reuse ANY active conversation for this customer on this channel
    // (even if wa_channel_id differs) to avoid duplicate conversations
    const { data: anyActive } = await supabase
      .from('conversations')
      .select('id')
      .eq('customer_id', customerId)
      .eq('channel', channel)
      .in('status', ['active', 'idle', 'escalated'])
      .order('last_message_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (anyActive?.id) {
      await supabase
        .from('conversations')
        .update({ wa_channel_id: waChannelId })
        .eq('id', anyActive.id)
      return { id: anyActive.id }
    }
  } else {
    const { data: existing } = await baseFilter.maybeSingle()
    if (existing?.id) return { id: existing.id }
  }

  const insertData: Record<string, unknown> = {
    customer_id: customerId,
    channel,
    channel_thread_id: channelThreadId ?? null,
    status: 'active',
  }
  if (waChannelId) insertData.wa_channel_id = waChannelId

  const { data: created, error } = await supabase
    .from('conversations')
    .insert(insertData)
    .select('id')
    .single()
  if (error || !created) throw error ?? new Error('failed to create conversation')
  return { id: created.id }
}

export interface RecordMessageInput {
  conversationId: string
  customerId: string
  role: 'customer' | 'agent' | 'staff' | 'system'
  content: string | null
  mediaUrls?: string[]
  mediaType?: 'image' | 'audio' | 'video' | 'document' | null
  intent?: string | null
  externalMessageId?: string | null
  wasSent?: boolean
  requiresReview?: boolean
  reviewReason?: string | null
  reviewedAt?: string | null
}

export async function recordMessage(input: RecordMessageInput): Promise<{ id: string }> {
  const supabase = getChatServerClient()
  const now = new Date().toISOString()
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: input.conversationId,
      customer_id: input.customerId,
      role: input.role,
      content: input.content,
      media_urls: input.mediaUrls ?? [],
      media_analysis: input.mediaType ? { type: input.mediaType } : null,
      intent: input.intent ?? null,
      external_message_id: input.externalMessageId ?? null,
      was_sent: input.wasSent ?? false,
      sent_at: input.wasSent ? now : null,
      requires_review: input.requiresReview ?? false,
      review_reason: input.reviewReason ?? null,
      reviewed_at: input.reviewedAt ?? null,
    })
    .select('id')
    .single()
  if (error || !data) throw error ?? new Error('failed to record message')

  // Update conversation timestamps so the list reorders and realtime fires
  const updateFields: Record<string, string> = { last_message_at: now }
  if (input.role === 'customer') updateFields.last_customer_at = now
  await supabase
    .from('conversations')
    .update(updateFields)
    .eq('id', input.conversationId)

  return { id: data.id }
}
