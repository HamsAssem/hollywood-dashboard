import { getChatServerClient } from '../supabase-server'
import type Anthropic from '@anthropic-ai/sdk'

export const searchProductsToolDef: Anthropic.Messages.Tool = {
  name: 'search_products',
  description:
    'Search the Beauty Bar product catalog by name, category, or description. Returns matching products with price, stock status, and image.',
  input_schema: {
    type: 'object' as const,
    properties: {
      query: {
        type: 'string',
        description: 'Product name, category, or description to search for. Examples: "روج أحمر", "lipstick", "كونسلر"',
      },
    },
    required: ['query'],
  },
}

export const checkStockToolDef: Anthropic.Messages.Tool = {
  name: 'check_stock',
  description: 'Check if a specific product is in stock by SKU.',
  input_schema: {
    type: 'object' as const,
    properties: {
      sku: {
        type: 'string',
        description: 'Product SKU code',
      },
    },
    required: ['sku'],
  },
}

export async function searchProducts(query: string): Promise<string> {
  const supabase = getChatServerClient()

  const { data, error } = await supabase
    .from('products')
    .select('sku, name_ar, name_en, price_egp, compare_at_egp, stock, category, image_url')
    .or(`name_ar.ilike.%${query}%,name_en.ilike.%${query}%,description_ar.ilike.%${query}%,category.ilike.%${query}%`)
    .eq('active', true)
    .limit(5)

  if (error) return `Error searching products: ${error.message}`
  if (!data || data.length === 0)
    return 'No products found matching this search. Try a different name or ask the customer for more details.'

  return data
    .map(
      (p) =>
        `• ${p.name_ar}${p.name_en ? ` (${p.name_en})` : ''}\n  SKU: ${p.sku} | Price: ${p.price_egp} EGP${p.compare_at_egp ? ` (was ${p.compare_at_egp})` : ''} | Stock: ${p.stock > 0 ? `${p.stock} available` : '❌ Out of stock'}\n  Category: ${p.category ?? 'N/A'}`,
    )
    .join('\n\n')
}

export async function checkStock(sku: string): Promise<string> {
  const supabase = getChatServerClient()

  const { data, error } = await supabase
    .from('products')
    .select('sku, name_ar, price_egp, stock')
    .eq('sku', sku)
    .eq('active', true)
    .single()

  if (error) return `Product with SKU "${sku}" not found.`
  return `${data.name_ar} (${data.sku}): ${data.stock > 0 ? `${data.stock} in stock, ${data.price_egp} EGP` : 'OUT OF STOCK'}`
}
