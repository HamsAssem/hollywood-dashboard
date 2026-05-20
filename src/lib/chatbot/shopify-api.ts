/**
 * Shopify Admin API integration for the chatbot.
 * - Product search by brand/type/color/size
 * - Order tracking via GraphQL
 * - Discount/offers lookup
 * - Order creation
 */

import type Anthropic from '@anthropic-ai/sdk'

const SHOP = process.env.SHOPIFY_SHOP_DOMAIN ?? ''
const TOKEN = process.env.SHOPIFY_ADMIN_TOKEN ?? ''
const API_VER = process.env.SHOPIFY_API_VERSION ?? '2025-01'

function shopifyRest(endpoint: string, options?: RequestInit) {
  return fetch(`https://${SHOP}/admin/api/${API_VER}${endpoint}`, {
    ...options,
    headers: {
      'X-Shopify-Access-Token': TOKEN,
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  })
}

function shopifyGraphQL(query: string, variables?: Record<string, unknown>) {
  return fetch(`https://${SHOP}/admin/api/${API_VER}/graphql.json`, {
    method: 'POST',
    headers: {
      'X-Shopify-Access-Token': TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  })
}

// ─── Brand list (125+ brands) ────────────────────────────────────────────────
const BRANDS = [
  'Chanel', 'Dior', 'Louis Vuitton', 'Hermès', 'Givenchy', 'Valentino',
  'Prada', 'Balenciaga', 'Bvlgari', 'Giorgio Armani', 'Gucci', 'Versace',
  'Dolce & Gabbana', 'Paco Rabanne', 'Carolina Herrera', 'Bottega Veneta',
  'Celine', 'Fendi', 'Burberry', 'Coach', 'Michael Kors', 'Kate Spade',
  'Marc Jacobs', 'Tom Ford', 'YSL', 'Saint Laurent',
  'Nike', 'Adidas', 'Converse', 'New Balance', 'On Running',
  'Reebok', 'Puma', 'Vans', 'Jordan', 'Air Jordan',
]

const PRODUCT_TYPES = [
  'BAGS', 'Sneakers', 'Heels', 'Watches', 'Wallets', 'Perfumes',
  'T-Shirts', 'Jeans', 'Jackets', 'Boots', 'Dresses', 'Hoodies',
  'Sandals', 'Slides', 'Belts', 'Sunglasses', 'Accessories',
]

// ─── Tool definitions ────────────────────────────────────────────────────────

export const searchShopifyProductsToolDef: Anthropic.Messages.Tool = {
  name: 'search_shopify_products',
  description: `Search Beauty Bar's Shopify catalog for products. Use when the customer asks about a specific brand, product type, or wants to browse.
Known brands: ${BRANDS.slice(0, 30).join(', ')}...
Known types: ${PRODUCT_TYPES.join(', ')}
Returns product name, price, available sizes/colors, and link.`,
  input_schema: {
    type: 'object' as const,
    properties: {
      vendor: {
        type: 'string',
        description: 'Brand/vendor name (e.g. "Chanel", "Nike"). Optional.',
      },
      product_type: {
        type: 'string',
        description: 'Product type (e.g. "BAGS", "Sneakers", "Perfumes"). Optional.',
      },
      query: {
        type: 'string',
        description: 'Free-text search query (e.g. "red bag", "size 40 sneakers"). Optional.',
      },
    },
    required: [],
  },
}

export const trackOrderToolDef: Anthropic.Messages.Tool = {
  name: 'track_order',
  description: 'Look up a customer order by order number (4-6 digits like #45778). Returns order status, items, shipping, payment, and fulfillment details.',
  input_schema: {
    type: 'object' as const,
    properties: {
      order_number: {
        type: 'string',
        description: 'The order number (digits only, e.g. "45778")',
      },
    },
    required: ['order_number'],
  },
}

export const getOffersToolDef: Anthropic.Messages.Tool = {
  name: 'get_current_offers',
  description: 'Get current active discount codes and promotions from Beauty Bar. Use when the customer asks about offers, discounts, coupons, or promotions.',
  input_schema: {
    type: 'object' as const,
    properties: {},
    required: [],
  },
}

export const createShopifyOrderToolDef: Anthropic.Messages.Tool = {
  name: 'create_order',
  description: `Create a new order on Shopify when the customer confirms they want to buy. ONLY call this after confirming: 1) product + variant, 2) quantity, 3) full shipping address (name, phone, address, city, governorate), 4) payment method.`,
  input_schema: {
    type: 'object' as const,
    properties: {
      variant_id: {
        type: 'number',
        description: 'Shopify variant ID of the product to order',
      },
      quantity: {
        type: 'number',
        description: 'Quantity to order (default 1)',
      },
      customer_name: {
        type: 'string',
        description: 'Customer full name',
      },
      customer_phone: {
        type: 'string',
        description: 'Customer phone number',
      },
      customer_email: {
        type: 'string',
        description: 'Customer email (optional)',
      },
      address: {
        type: 'object',
        description: 'Shipping address',
        properties: {
          address1: { type: 'string', description: 'Street address' },
          city: { type: 'string', description: 'City/area' },
          province: { type: 'string', description: 'Governorate' },
          country: { type: 'string', description: 'Country code (default EG)' },
        },
        required: ['address1', 'city', 'province'],
      },
      payment_method: {
        type: 'string',
        description: 'Payment method: cod, visa, instapay, vodafone_cash, installment',
      },
    },
    required: ['variant_id', 'quantity', 'customer_name', 'customer_phone', 'address'],
  },
}

// ─── Tool implementations ────────────────────────────────────────────────────

export async function searchShopifyProducts(args: {
  vendor?: string
  product_type?: string
  query?: string
}): Promise<string> {
  try {
    const params = new URLSearchParams({
      limit: '15',
      status: 'active',
      fields: 'id,title,handle,vendor,product_type,variants,images',
    })

    if (args.vendor) params.set('vendor', args.vendor)
    if (args.product_type) params.set('product_type', args.product_type)

    const res = await shopifyRest(`/products.json?${params}`)
    if (!res.ok) return `Error searching products: ${res.status}`

    const data = await res.json()
    const products = data.products ?? []

    if (products.length === 0) {
      return 'No products found matching your search. Try a different brand or category.'
    }

    // If there's a free-text query, filter further
    let filtered = products
    if (args.query) {
      const q = args.query.toLowerCase()
      filtered = products.filter((p: Record<string, unknown>) =>
        JSON.stringify(p).toLowerCase().includes(q),
      )
      if (filtered.length === 0) filtered = products // fall back to unfiltered
    }

    return filtered.slice(0, 10).map((p: Record<string, unknown>) => {
      const variants = (p.variants as Array<Record<string, unknown>>) ?? []
      const prices = variants.map((v) => Number(v.price)).filter(Boolean)
      const minPrice = Math.min(...prices)
      const maxPrice = Math.max(...prices)
      const priceStr = minPrice === maxPrice ? `${minPrice} EGP` : `${minPrice}–${maxPrice} EGP`

      const sizes = [...new Set(variants.map((v) => v.option1 as string).filter(Boolean))]
      const colors = [...new Set(variants.map((v) => v.option2 as string).filter(Boolean))]
      const inStock = variants.filter((v) => Number(v.inventory_quantity ?? 0) > 0)

      const variantInfo = variants.slice(0, 5).map((v) => {
        const opts = [v.option1, v.option2, v.option3].filter(Boolean).join(' / ')
        return `  - ${opts}: ${v.price} EGP (stock: ${v.inventory_quantity ?? '?'}) [variant_id: ${v.id}]`
      }).join('\n')

      return [
        `**${p.title}** — ${p.vendor}`,
        `Price: ${priceStr}`,
        sizes.length > 0 ? `Sizes: ${sizes.join(', ')}` : '',
        colors.length > 0 ? `Colors: ${colors.join(', ')}` : '',
        `In stock variants: ${inStock.length}/${variants.length}`,
        variantInfo,
        `Link: https://beauty-bareg.net/products/${p.handle}`,
      ].filter(Boolean).join('\n')
    }).join('\n\n---\n\n')
  } catch (e) {
    return `Product search error: ${e instanceof Error ? e.message : String(e)}`
  }
}

export async function trackOrder(orderNumber: string): Promise<string> {
  try {
    const query = `{
      orders(first: 1, query: "name:#${orderNumber}") {
        edges {
          node {
            id
            name
            createdAt
            displayFinancialStatus
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount currencyCode } }
            subtotalPriceSet { shopMoney { amount currencyCode } }
            totalShippingPriceSet { shopMoney { amount currencyCode } }
            lineItems(first: 20) {
              edges {
                node {
                  title
                  quantity
                  variant { title }
                  originalUnitPriceSet { shopMoney { amount currencyCode } }
                }
              }
            }
            shippingAddress {
              name phone address1 city province country
            }
            fulfillments(first: 5) {
              trackingInfo { number url company }
              status
              createdAt
            }
          }
        }
      }
    }`

    const res = await shopifyGraphQL(query)
    if (!res.ok) return `Error tracking order: ${res.status}`

    const data = await res.json()
    const edges = data.data?.orders?.edges ?? []

    if (edges.length === 0) {
      return `Order #${orderNumber} not found. Please check the order number and try again.`
    }

    const order = edges[0].node
    const items = (order.lineItems?.edges ?? []).map((e: Record<string, unknown>) => {
      const n = e.node as Record<string, unknown>
      const variant = n.variant as Record<string, unknown> | null
      const price = n.originalUnitPriceSet as Record<string, Record<string, string>>
      return `- ${n.title}${variant?.title ? ` (${variant.title})` : ''} × ${n.quantity} — ${price?.shopMoney?.amount} ${price?.shopMoney?.currencyCode}`
    }).join('\n')

    const shipping = order.shippingAddress
    const fulfillments = (order.fulfillments ?? []).map((f: Record<string, unknown>) => {
      const tracking = (f.trackingInfo as Array<Record<string, string>>) ?? []
      const trackStr = tracking.map((t) => `${t.company}: ${t.number}`).join(', ')
      return `Status: ${f.status}${trackStr ? ` | Tracking: ${trackStr}` : ''}`
    }).join('\n')

    return [
      `**Order ${order.name}**`,
      `Created: ${new Date(order.createdAt).toLocaleDateString('en-EG')}`,
      `Payment: ${order.displayFinancialStatus}`,
      `Fulfillment: ${order.displayFulfillmentStatus ?? 'Unfulfilled'}`,
      `Total: ${order.totalPriceSet.shopMoney.amount} ${order.totalPriceSet.shopMoney.currencyCode}`,
      '',
      '**Items:**',
      items,
      '',
      shipping ? `**Shipping to:** ${shipping.name}, ${shipping.address1}, ${shipping.city}, ${shipping.province}` : '',
      fulfillments ? `\n**Fulfillment:**\n${fulfillments}` : '',
    ].filter(Boolean).join('\n')
  } catch (e) {
    return `Order tracking error: ${e instanceof Error ? e.message : String(e)}`
  }
}

export async function getCurrentOffers(): Promise<string> {
  try {
    // Check Shopify price rules for active discounts
    const res = await shopifyRest('/price_rules.json?limit=10')
    if (!res.ok) {
      // Fallback: return known static offer
      return `Current offers:\n- Code: **RAM10** — 10% off all products sitewide at https://beauty-bareg.net/\n- Only one discount code per order allowed.`
    }

    const data = await res.json()
    const rules = (data.price_rules ?? []).filter((r: Record<string, unknown>) => {
      const starts = r.starts_at ? new Date(r.starts_at as string) : null
      const ends = r.ends_at ? new Date(r.ends_at as string) : null
      const now = new Date()
      if (starts && starts > now) return false
      if (ends && ends < now) return false
      return true
    })

    if (rules.length === 0) {
      return `Current offers:\n- Code: **RAM10** — 10% off all products sitewide at https://beauty-bareg.net/\n- Only one discount code per order allowed.`
    }

    const offers = rules.map((r: Record<string, unknown>) => {
      const value = Math.abs(Number(r.value ?? 0))
      const type = r.value_type === 'percentage' ? `${value}% off` : `${value} EGP off`
      return `- Code: **${r.title}** — ${type}${r.target_type === 'line_item' ? ' on select items' : ' sitewide'}`
    }).join('\n')

    return `Current offers:\n${offers}\n\nNote: Only one discount code per order allowed.`
  } catch (e) {
    return `Current offers:\n- Code: **RAM10** — 10% off all products sitewide at https://beauty-bareg.net/\n- Only one discount code per order allowed.\n(Could not fetch live offers: ${e instanceof Error ? e.message : String(e)})`
  }
}

export async function createOrder(args: {
  variant_id: number
  quantity: number
  customer_name: string
  customer_phone: string
  customer_email?: string
  address: {
    address1: string
    city: string
    province: string
    country?: string
  }
  payment_method?: string
}): Promise<string> {
  try {
    const nameParts = args.customer_name.split(' ')
    const firstName = nameParts[0] ?? ''
    const lastName = nameParts.slice(1).join(' ') || ''

    const orderPayload = {
      order: {
        line_items: [
          {
            variant_id: args.variant_id,
            quantity: args.quantity || 1,
          },
        ],
        customer: {
          first_name: firstName,
          last_name: lastName,
          phone: args.customer_phone,
          email: args.customer_email || undefined,
        },
        shipping_address: {
          first_name: firstName,
          last_name: lastName,
          phone: args.customer_phone,
          address1: args.address.address1,
          city: args.address.city,
          province: args.address.province,
          country: args.address.country || 'EG',
        },
        financial_status: args.payment_method === 'cod' ? 'pending' : 'paid',
        tags: `chatbot-order, payment:${args.payment_method || 'cod'}`,
        note: `Order placed via chatbot. Payment: ${args.payment_method || 'cod'}`,
        send_receipt: true,
        inventory_behaviour: 'decrement_ignoring_policy',
      },
    }

    const res = await shopifyRest('/orders.json', {
      method: 'POST',
      body: JSON.stringify(orderPayload),
    })

    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      return `Failed to create order: ${JSON.stringify(err.errors ?? err)}`
    }

    const data = await res.json()
    const order = data.order

    return [
      `✅ Order created successfully!`,
      `Order: **${order.name}**`,
      `Total: ${order.total_price} ${order.currency}`,
      `Status: ${order.financial_status}`,
      `Track your order at: ${order.order_status_url || 'https://beauty-bareg.net/'}`,
    ].join('\n')
  } catch (e) {
    return `Order creation error: ${e instanceof Error ? e.message : String(e)}`
  }
}
