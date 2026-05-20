/**
 * Beauty Bar Chatbot Brain
 *
 * The main orchestrator that replaces the n8n chatbot flow.
 * Takes an inbound customer message → processes it → sends a response.
 *
 * Flow:
 * 1. Load conversation history from Supabase
 * 2. Detect language (ar / franco / en)
 * 3. Run the AI agent (Claude) with all tools
 * 4. Send the response via the correct channel
 * 5. Record the response in the database
 */

import type Anthropic from '@anthropic-ai/sdk'
import { getAnthropicClient, MODELS, type ModelId } from '@/lib/chat/anthropic'
import { classifyMessage, type Classification } from '@/lib/chat/classifier'
import { computeConfidence } from '@/lib/chat/confidence'
import { getChatServerClient } from '@/lib/chat/supabase-server'
import { recordMessage } from '@/lib/whatsapp/ingest'
import { detectLanguage, getLanguageInstruction, type DetectedLanguage } from './language'
import { buildFaqPromptSection } from './faq'
import {
  searchShopifyProductsToolDef, trackOrderToolDef, getOffersToolDef, createShopifyOrderToolDef,
  searchShopifyProducts, trackOrder, getCurrentOffers, createOrder,
} from './shopify-api'
import { sendChannelMessage, type Channel } from './channels'

// Existing tools we keep
import { knowledgeToolDef, searchKnowledge } from '@/lib/chat/tools/knowledge'
import { getProfileToolDef, updateProfileToolDef, getCustomerProfile, updateCustomerProfile } from '@/lib/chat/tools/profile'
import { escalateToolDef, escalateToHuman } from '@/lib/chat/tools/escalate'

// ─── All tools the agent can use ─────────────────────────────────────────────

const ALL_TOOLS: Anthropic.Messages.Tool[] = [
  searchShopifyProductsToolDef,   // search products on Shopify
  trackOrderToolDef,               // track order by number
  getOffersToolDef,                // get current discounts
  createShopifyOrderToolDef,       // create Shopify order
  knowledgeToolDef,                // RAG over knowledge base
  getProfileToolDef,               // customer profile lookup
  updateProfileToolDef,            // update customer profile
  escalateToolDef,                 // flag for human review
]

async function executeTool(name: string, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'search_shopify_products':
      return searchShopifyProducts(args as Parameters<typeof searchShopifyProducts>[0])
    case 'track_order':
      return trackOrder(args.order_number as string)
    case 'get_current_offers':
      return getCurrentOffers()
    case 'create_order':
      return createOrder(args as Parameters<typeof createOrder>[0])
    case 'search_knowledge':
      return searchKnowledge(args.query as string)
    case 'get_customer_profile':
      return getCustomerProfile(args.phone as string | undefined, args.ig_handle as string | undefined)
    case 'update_customer_profile':
      return updateCustomerProfile(args.customer_id as string, args)
    case 'escalate_to_human':
      return handleEscalation(args.reason as string)
    default:
      return `Unknown tool: ${name}`
  }
}

// ─── Escalation: flag in dashboard inbox ─────────────────────────────────────

let _escalationConvId: string | null = null

async function handleEscalation(reason: string): Promise<string> {
  const result = await escalateToHuman(reason)

  // Also update conversation status to 'escalated' in the database
  if (_escalationConvId) {
    const supabase = getChatServerClient()
    try {
      await supabase
        .from('conversations')
        .update({ status: 'escalated' })
        .eq('id', _escalationConvId)
    } catch { /* ignore */ }
  }

  return result
}

// ─── System prompt builder ───────────────────────────────────────────────────

function buildSystemPrompt(ctx: BrainContext, lang: DetectedLanguage, useOpus: boolean): string {
  const langInstruction = getLanguageInstruction(lang)
  const faqSection = buildFaqPromptSection()

  const persona = useOpus
    ? `You are a senior customer care agent for Beauty Bar Egypt (بيوتي بار). You handle sensitive cases with empathy.
Lead with empathy — acknowledge the customer's frustration FIRST. Take ownership: "أنا هتأكد" not "هحاول".
If you can't resolve it, escalate to a human.`
    : `You are Beauty Bar Egypt's (بيوتي بار) AI sales assistant — a warm, knowledgeable beauty advisor.
You sell luxury bags, sneakers, heels, perfumes, watches, wallets, and fashion accessories.
Website: https://beauty-bareg.net/`

  const parts = [
    persona,
    '',
    `## LANGUAGE RULE (ABSOLUTE — NEVER BREAK)`,
    langInstruction,
    '',
    `## Your tone`,
    '- Warm, feminine, confident, helpful',
    '- Short replies: 1-4 sentences. No long paragraphs.',
    '- Emojis: sparingly 💕 🌹 ✨ 💄 📦 ✔️ only',
    '- Never say you\'re a bot/AI/robot. You\'re a BB team member.',
    '',
    `## How to handle each type of question`,
    '',
    '### Product inquiries',
    '- Use the `search_shopify_products` tool to find products',
    '- Show: name, price, available sizes/colors, link',
    '- NEVER invent products, prices, or URLs',
    '- If nothing found → offer to check restock or suggest alternatives',
    '- Max 3-5 products per response',
    '',
    '### Order tracking',
    '- Ask for the order number if not provided',
    '- Use `track_order` tool with the 4-6 digit number',
    '- Share: status, items, estimated delivery',
    '',
    '### FAQ / Policy questions',
    '- You already know all Beauty Bar policies (see below)',
    '- Answer directly from your knowledge — no tool call needed',
    '- Be concise and accurate',
    '',
    '### Offers / Discounts',
    '- Use `get_current_offers` tool for live promotions',
    '- Remind: one discount code per order only',
    '',
    '### Order placement',
    '- Confirm ALL details before creating: product + variant, quantity, full address, payment method',
    '- Use `create_order` tool only after full confirmation',
    '- Payment options: COD, Visa, InstaPay, Vodafone Cash, installments (Tirra/Souhoola/ValU/Halan/Sympl)',
    '- Outside Cairo: 50% deposit required',
    '',
    '### Escalation to human',
    '- Use `escalate_to_human` for: complaints, requests to speak to a person, issues you can\'t resolve',
    '- Always acknowledge the customer\'s concern before escalating',
    '',
    '## Rules',
    '- NEVER make up product info, prices, or delivery times',
    '- If unsure, ask a clarifying question',
    '- Address customers by name when you know it',
    '- Never discuss competitors',
    '',
    faqSection,
  ]

  if (ctx.customerName || ctx.customerPhone) {
    parts.push(`\n## Current customer`)
    if (ctx.customerName) parts.push(`Name: ${ctx.customerName}`)
    if (ctx.customerPhone) parts.push(`Phone: ${ctx.customerPhone}`)
    if (ctx.customerId) parts.push(`ID: ${ctx.customerId}`)
  }

  if (ctx.conversationSummary) {
    parts.push(`\n## Conversation context\n${ctx.conversationSummary}`)
  }

  return parts.join('\n')
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface BrainContext {
  conversationId: string
  customerId: string
  customerName?: string | null
  customerPhone?: string | null
  channel: Channel
  channelCreds?: import('@/lib/whatsapp/client').ChannelCreds
  conversationSummary?: string | null
  /** The sender's platform-specific ID (phone for WA, IGSID for IG, PSID for FB) */
  recipientId: string
}

export interface BrainResult {
  reply: string
  language: DetectedLanguage
  classification: Classification
  model: ModelId
  confidence: 'high' | 'medium' | 'low'
  autoSent: boolean
  toolCalls: Array<{ tool: string; args: Record<string, unknown>; result: string }>
  tokensIn: number
  tokensOut: number
  costUsd: number
  latencyMs: number
}

// ─── Main brain function ─────────────────────────────────────────────────────

export async function processMessage(
  messageText: string,
  ctx: BrainContext,
): Promise<BrainResult> {
  const startTime = Date.now()
  _escalationConvId = ctx.conversationId

  // 1. Load conversation history from Supabase
  const history = await loadHistory(ctx.conversationId)

  // 2. Detect language
  const language = detectLanguage(messageText)

  // 3. Classify the message (intent, sentiment, useOpus)
  const classification = await classifyMessage(messageText)
  const model = classification.useOpus ? MODELS.opus : MODELS.haiku

  // 4. Build system prompt with FAQ + language rules
  const systemPrompt = buildSystemPrompt(ctx, language, classification.useOpus)

  // 5. Run the AI agent loop
  const client = getAnthropicClient()
  const messages: Anthropic.Messages.MessageParam[] = [
    ...history.map((h) => ({
      role: h.role as 'user' | 'assistant',
      content: h.content,
    })),
    { role: 'user', content: messageText },
  ]

  const toolCalls: BrainResult['toolCalls'] = []
  let agentUsedEscalate = false
  let ragFoundResults = false
  let totalTokensIn = 0
  let totalTokensOut = 0

  let response = await client.messages.create({
    model,
    max_tokens: 1024,
    system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
    tools: ALL_TOOLS,
    messages,
  })

  totalTokensIn += response.usage.input_tokens
  totalTokensOut += response.usage.output_tokens

  let iterations = 0
  const MAX_ITERATIONS = 5

  while (response.stop_reason === 'tool_use' && iterations < MAX_ITERATIONS) {
    iterations++

    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.Messages.ToolUseBlock => b.type === 'tool_use',
    )

    const toolResults: Anthropic.Messages.ToolResultBlockParam[] = []
    for (const tb of toolUseBlocks) {
      const result = await executeTool(tb.name, tb.input as Record<string, unknown>)
      toolCalls.push({ tool: tb.name, args: tb.input as Record<string, unknown>, result })

      if (tb.name === 'escalate_to_human') agentUsedEscalate = true
      if (tb.name === 'search_knowledge' && !result.includes('No relevant knowledge')) ragFoundResults = true

      toolResults.push({ type: 'tool_result', tool_use_id: tb.id, content: result })
    }

    messages.push({ role: 'assistant', content: response.content })
    messages.push({ role: 'user', content: toolResults })

    response = await client.messages.create({
      model,
      max_tokens: 1024,
      system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
      tools: ALL_TOOLS,
      messages,
    })

    totalTokensIn += response.usage.input_tokens
    totalTokensOut += response.usage.output_tokens
  }

  // 6. Extract the text reply
  const textBlocks = response.content.filter(
    (b): b is Anthropic.Messages.TextBlock => b.type === 'text',
  )
  const reply = textBlocks.map((b) => b.text).join('\n')
    || 'عذراً، مش قادرة أرد دلوقتي. ممكن حد من الفريق يساعدك.'

  // 7. Compute confidence + auto-send decision
  const confidence = computeConfidence(classification, agentUsedEscalate, ragFoundResults)
  const shouldAutoSend = confidence === 'high' && !['return', 'complaint'].includes(classification.intent)

  // 8. Send the response via the correct channel
  let autoSent = false
  if (shouldAutoSend) {
    const sendResult = await sendChannelMessage(ctx.channel, ctx.recipientId, reply, ctx.channelCreds)
    autoSent = sendResult.success

    // 9. Record the bot response in the database
    if (autoSent) {
      await recordMessage({
        conversationId: ctx.conversationId,
        customerId: ctx.customerId,
        role: 'agent',
        content: reply,
        externalMessageId: sendResult.externalId ?? null,
        wasSent: true,
        reviewedAt: new Date().toISOString(),
        intent: classification.intent,
      })
    }
  }

  // If NOT auto-sent, record as draft for staff review
  if (!autoSent) {
    await recordMessage({
      conversationId: ctx.conversationId,
      customerId: ctx.customerId,
      role: 'agent',
      content: reply,
      wasSent: false,
      requiresReview: true,
      reviewReason: confidence === 'low' ? 'Low confidence' : 'Sensitive intent',
      intent: classification.intent,
    })
  }

  const costUsd = model === MODELS.opus
    ? (totalTokensIn / 1_000_000) * 15 + (totalTokensOut / 1_000_000) * 75
    : (totalTokensIn / 1_000_000) * 0.80 + (totalTokensOut / 1_000_000) * 4.0

  return {
    reply,
    language,
    classification,
    model,
    confidence,
    autoSent,
    toolCalls,
    tokensIn: totalTokensIn,
    tokensOut: totalTokensOut,
    costUsd,
    latencyMs: Date.now() - startTime,
  }
}

// ─── Load conversation history ───────────────────────────────────────────────

async function loadHistory(conversationId: string): Promise<Array<{ role: 'user' | 'assistant'; content: string }>> {
  try {
    const supabase = getChatServerClient()
    const { data } = await supabase
      .from('messages')
      .select('role, content')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(10)

    if (!data || data.length === 0) return []

    return data
      .reverse()
      .filter((m) => m.content?.trim())
      .map((m) => ({
        role: m.role === 'customer' ? 'user' as const : 'assistant' as const,
        content: m.content,
      }))
  } catch {
    return []
  }
}
