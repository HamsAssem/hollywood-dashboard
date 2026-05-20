// Server-only Shopify Admin API client
// Used exclusively in Next.js API routes (never imported client-side)

const SHOP = process.env.SHOPIFY_SHOP_DOMAIN!
const TOKEN = process.env.SHOPIFY_ADMIN_TOKEN!
const VERSION = process.env.SHOPIFY_API_VERSION || '2025-01'
// Egypt Standard Time is UTC+2 (no DST since 2011)
const TZ = '+02:00'

export interface ShopifyOrder {
  id: number
  order_number: number
  name: string
  created_at: string
  updated_at: string
  cancelled_at: string | null
  cancel_reason: string | null
  financial_status: string
  fulfillment_status: string | null
  total_price: string
  subtotal_price: string
  total_discounts: string
  payment_gateway: string
  discount_codes?: Array<{ code: string; amount: string; type: string }>
  customer: { first_name: string; last_name: string; phone: string | null } | null
  refunds: ShopifyRefund[]
  fulfillments: ShopifyFulfillment[]
  line_items: ShopifyLineItem[]
}

export interface ShopifyRefund {
  id: number
  created_at: string
  transactions: { amount: string; kind: string; status: string }[]
}

export interface ShopifyFulfillment {
  id: number
  created_at: string
  status: string
}

export interface ShopifyLineItem {
  product_id: number | null
  variant_id: number | null
  title: string
  variant_title: string | null
  sku: string | null
  quantity: number
  price: string
  total_discount: string
}

export interface ShopifyCheckout {
  id: number
  created_at: string
  completed_at: string | null
  total_price: string
}

/** Build Egypt-timezone date boundaries for a YYYY-MM-DD string */
export function dateRange(date: string) {
  return {
    min: `${date}T00:00:00${TZ}`,
    max: `${date}T23:59:59${TZ}`,
  }
}

/** Low-level fetch wrapper — throws on non-OK responses */
async function shopifyGet(path: string): Promise<Response> {
  const url = `https://${SHOP}/admin/api/${VERSION}${path}`
  const res = await fetch(url, {
    headers: { 'X-Shopify-Access-Token': TOKEN },
    cache: 'no-store',
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Shopify ${res.status} ${path}: ${text}`)
  }
  return res
}

/** Fetch all orders for a single calendar date (Egypt TZ), with pagination */
export async function fetchOrdersForDate(date: string): Promise<ShopifyOrder[]> {
  const { min, max } = dateRange(date)
  return fetchOrdersInRange(min, max)
}

/** Fetch all orders between two ISO timestamps, with cursor pagination */
export async function fetchOrdersInRange(
  createdAtMin: string,
  createdAtMax: string,
): Promise<ShopifyOrder[]> {
  const fields = [
    'id', 'order_number', 'name', 'created_at', 'updated_at',
    'cancelled_at', 'cancel_reason', 'financial_status', 'fulfillment_status',
    'total_price', 'subtotal_price', 'total_discounts', 'payment_gateway', 'discount_codes',
    'customer', 'refunds', 'fulfillments', 'line_items',
  ].join(',')

  const allOrders: ShopifyOrder[] = []
  let pageInfo: string | null = null

  do {
    let qs: string
    if (pageInfo) {
      qs = `limit=250&page_info=${encodeURIComponent(pageInfo)}&fields=${fields}`
    } else {
      qs = [
        `status=any`,
        `created_at_min=${encodeURIComponent(createdAtMin)}`,
        `created_at_max=${encodeURIComponent(createdAtMax)}`,
        `limit=250`,
        `fields=${fields}`,
      ].join('&')
    }

    const res = await shopifyGet(`/orders.json?${qs}`)
    const body = await res.json() as { orders: ShopifyOrder[] }
    allOrders.push(...body.orders)

    // Shopify cursor pagination via Link header
    const link = res.headers.get('Link') ?? ''
    const nextMatch = link.match(/<[^>]+[?&]page_info=([^&>]+)[^>]*>;\s*rel="next"/)
    pageInfo = nextMatch ? nextMatch[1] : null
  } while (pageInfo)

  return allOrders
}

/** Fetch abandoned checkouts for a date */
export async function fetchAbandonedCheckouts(date: string): Promise<ShopifyCheckout[]> {
  const { min, max } = dateRange(date)
  const qs = [
    `created_at_min=${encodeURIComponent(min)}`,
    `created_at_max=${encodeURIComponent(max)}`,
    `limit=250`,
    `fields=id,created_at,completed_at,total_price`,
  ].join('&')

  try {
    const res = await shopifyGet(`/checkouts.json?${qs}`)
    const body = await res.json() as { checkouts: ShopifyCheckout[] }
    // Only count checkouts that were NOT completed
    return (body.checkouts ?? []).filter((c) => !c.completed_at)
  } catch {
    return []
  }
}

/** Fetch currently open unfulfilled orders (for ops alerts) */
export async function fetchUnfulfilledOrders(): Promise<ShopifyOrder[]> {
  const fields = [
    'id', 'order_number', 'name', 'created_at', 'financial_status',
    'total_price', 'payment_gateway', 'customer',
  ].join(',')
  try {
    const res = await shopifyGet(
      `/orders.json?status=open&fulfillment_status=unfulfilled&limit=250&fields=${fields}`,
    )
    const body = await res.json() as { orders: ShopifyOrder[] }
    return body.orders ?? []
  } catch {
    return []
  }
}

// ---------------------------------------------------------------------------
// Payment gateway helpers
// ---------------------------------------------------------------------------

function gw(order: ShopifyOrder): string {
  return (order.payment_gateway ?? '').toLowerCase()
}

export function isCod(order: ShopifyOrder): boolean {
  const g = gw(order)
  return g.includes('cod') || g.includes('cash') || g.includes('pay_on_delivery') || g.includes('cash_on_delivery')
}

export function isValU(order: ShopifyOrder): boolean {
  return gw(order).includes('valu')
}

export function isSympl(order: ShopifyOrder): boolean {
  return gw(order).includes('sympl')
}

export function isPaymobCard(order: ShopifyOrder): boolean {
  const g = gw(order)
  return g.includes('paymob') && (g.includes('card') || g.includes('credit'))
}

export function isPaymobAccept(order: ShopifyOrder): boolean {
  const g = gw(order)
  return g.includes('paymob') && !g.includes('card') && !g.includes('credit')
}

export function isManual(order: ShopifyOrder): boolean {
  return gw(order) === 'manual' || gw(order) === ''
}

/** Sum of all refund transactions for an order */
export function orderRefundAmount(order: ShopifyOrder): number {
  return order.refunds.reduce((sum, ref) => {
    const txTotal = ref.transactions
      .filter((t) => t.kind === 'refund' && t.status === 'success')
      .reduce((s, t) => s + parseFloat(t.amount), 0)
    return sum + txTotal
  }, 0)
}

/** Whether the order was cancelled */
export function isCancelled(order: ShopifyOrder): boolean {
  return !!order.cancelled_at
}

/** Whether the order has an actual monetary refund processed */
export function isRefunded(order: ShopifyOrder): boolean {
  return ['refunded', 'partially_refunded'].includes(order.financial_status)
}

/** Days between two ISO date strings */
export function daysBetween(from: string, to: string): number {
  return Math.max(0, (new Date(to).getTime() - new Date(from).getTime()) / 86400000)
}

/** Extract YYYY-MM-DD date in Egypt timezone from an ISO timestamp */
export function toEgyptDate(iso: string): string {
  // Egypt is UTC+2; shift by 2 hours then take date
  const d = new Date(new Date(iso).getTime() + 2 * 3600 * 1000)
  return d.toISOString().slice(0, 10)
}
