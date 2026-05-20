import { getChatServerClient } from '../supabase-server'
import type Anthropic from '@anthropic-ai/sdk'

export const getOrderToolDef: Anthropic.Messages.Tool = {
  name: 'get_order',
  description: 'Look up an order by order number (e.g. BB-CHAT-00001) or customer phone.',
  input_schema: {
    type: 'object' as const,
    properties: {
      order_number: { type: 'string', description: 'Order number like BB-CHAT-00001' },
      customer_phone: { type: 'string', description: 'Customer phone to find their latest order' },
    },
  },
}

export const getCustomerOrdersToolDef: Anthropic.Messages.Tool = {
  name: 'get_customer_orders',
  description: 'Get all orders for a customer by their customer ID. Shows recent orders with status.',
  input_schema: {
    type: 'object' as const,
    properties: {
      customer_id: { type: 'string', description: 'Customer UUID' },
    },
    required: ['customer_id'],
  },
}

export async function getOrder(orderNumber?: string, customerPhone?: string): Promise<string> {
  const supabase = getChatServerClient()

  if (orderNumber) {
    const { data, error } = await supabase
      .from('orders')
      .select('*, customer_profiles!inner(name, phone)')
      .eq('order_number', orderNumber)
      .maybeSingle()

    if (error) return `Error looking up order: ${error.message}`
    if (!data) return `Order "${orderNumber}" not found.`

    return JSON.stringify({
      order_number: data.order_number,
      status: data.status,
      items: data.items,
      total: `${data.total_egp} EGP`,
      payment: data.payment_method,
      address: data.address,
      created: data.created_at,
    }, null, 2)
  }

  if (customerPhone) {
    const { data: profile } = await supabase
      .from('customer_profiles')
      .select('id')
      .eq('phone', customerPhone)
      .maybeSingle()

    if (!profile) return 'No customer found with this phone number.'

    const { data, error } = await supabase
      .from('orders')
      .select('order_number, status, total_egp, items, created_at')
      .eq('customer_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(3)

    if (error) return `Error: ${error.message}`
    if (!data || data.length === 0) return 'No orders found for this customer.'

    return data
      .map(
        (o) =>
          `Order ${o.order_number}: ${o.status} | ${o.total_egp} EGP | ${new Date(o.created_at).toLocaleDateString('ar-EG')}`,
      )
      .join('\n')
  }

  return 'Need either order_number or customer_phone.'
}

export async function getCustomerOrders(customerId: string): Promise<string> {
  const supabase = getChatServerClient()

  const { data, error } = await supabase
    .from('orders')
    .select('order_number, status, total_egp, items, created_at')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(5)

  if (error) return `Error: ${error.message}`
  if (!data || data.length === 0) return 'No orders found for this customer.'

  return data
    .map(
      (o) =>
        `Order ${o.order_number}: ${o.status} | ${o.total_egp} EGP | ${new Date(o.created_at).toLocaleDateString('ar-EG')}`,
    )
    .join('\n')
}
