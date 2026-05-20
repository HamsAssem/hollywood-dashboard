import { getChatServerClient } from '../supabase-server'
import type Anthropic from '@anthropic-ai/sdk'

export const getProfileToolDef: Anthropic.Messages.Tool = {
  name: 'get_customer_profile',
  description:
    'Look up a customer profile by phone number or Instagram handle. Returns name, past orders, preferences, and lifetime value.',
  input_schema: {
    type: 'object' as const,
    properties: {
      phone: { type: 'string', description: 'Customer phone number (E.164 format or local Egyptian)' },
      ig_handle: { type: 'string', description: 'Instagram handle (without @)' },
    },
  },
}

export const updateProfileToolDef: Anthropic.Messages.Tool = {
  name: 'update_customer_profile',
  description:
    'Update customer profile with new information learned during the conversation (name, address, preferences, etc). Call this when the customer shares personal details.',
  input_schema: {
    type: 'object' as const,
    properties: {
      customer_id: { type: 'string', description: 'Customer UUID' },
      name: { type: 'string', description: 'Customer name' },
      preferred_payment: { type: 'string', enum: ['cod', 'instapay', 'card', 'wallet'] },
      preferred_language: { type: 'string', enum: ['ar-eg', 'ar-ms', 'en'] },
      default_address: {
        type: 'object',
        description: 'Customer address with governorate, area, street, building, floor, landmark, notes',
      },
      notes: { type: 'string', description: 'Freeform notes about the customer' },
    },
    required: ['customer_id'],
  },
}

export async function getCustomerProfile(phone?: string, igHandle?: string): Promise<string> {
  const supabase = getChatServerClient()

  let query = supabase
    .from('customer_profiles')
    .select('*')

  if (phone) query = query.eq('phone', phone)
  else if (igHandle) query = query.eq('ig_handle', igHandle)
  else return 'Need either phone or ig_handle to look up a customer.'

  const { data, error } = await query.maybeSingle()

  if (error) return `Error looking up customer: ${error.message}`
  if (!data) return 'No customer profile found. This appears to be a new customer.'

  return JSON.stringify({
    id: data.id,
    name: data.name ?? 'Unknown',
    phone: data.phone,
    ig_handle: data.ig_handle,
    preferred_language: data.preferred_language,
    preferred_payment: data.preferred_payment,
    lifetime_orders: data.lifetime_orders,
    lifetime_value_egp: data.lifetime_value_egp,
    tags: data.tags,
    tone_preference: data.tone_preference,
    notes: data.notes,
    last_seen: data.last_seen_at,
  }, null, 2)
}

export async function updateCustomerProfile(
  customerId: string,
  updates: Record<string, unknown>,
): Promise<string> {
  const supabase = getChatServerClient()

  const { customer_id: _, ...fields } = updates
  const { error } = await supabase
    .from('customer_profiles')
    .update({ ...fields, last_seen_at: new Date().toISOString() })
    .eq('id', customerId)

  if (error) return `Failed to update profile: ${error.message}`
  return 'Customer profile updated successfully.'
}
