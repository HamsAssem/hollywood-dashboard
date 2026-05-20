import type Anthropic from '@anthropic-ai/sdk'
import { getAnthropicClient, MODELS, type ModelId } from './anthropic'
import { classifyMessage, type Classification } from './classifier'
import { HAIKU_SALES_PERSONA, OPUS_EMPATHY_PERSONA } from './persona'
import { computeConfidence } from './confidence'
import { knowledgeToolDef, searchKnowledge } from './tools/knowledge'
import { searchProductsToolDef, checkStockToolDef, searchProducts, checkStock } from './tools/products'
import { getOrderToolDef, getCustomerOrdersToolDef, getOrder, getCustomerOrders } from './tools/orders'
import { getProfileToolDef, updateProfileToolDef, getCustomerProfile, updateCustomerProfile } from './tools/profile'
import { escalateToolDef, escalateToHuman } from './tools/escalate'

const ALL_TOOLS: Anthropic.Messages.Tool[] = [
  knowledgeToolDef,
  searchProductsToolDef,
  checkStockToolDef,
  getOrderToolDef,
  getCustomerOrdersToolDef,
  getProfileToolDef,
  updateProfileToolDef,
  escalateToolDef,
]

export interface AgentContext {
  customerName?: string
  customerPhone?: string
  customerId?: string
  conversationSummary?: string
  history: Array<{ role: 'user' | 'assistant'; content: string }>
}

export interface AgentTurn {
  reply: string
  classification: Classification
  model: ModelId
  confidence: 'high' | 'medium' | 'low'
  autoSend: boolean
  toolCalls: Array<{ tool: string; args: Record<string, unknown>; result: string }>
  tokensIn: number
  tokensOut: number
  costUsd: number
  latencyMs: number
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
): Promise<string> {
  switch (name) {
    case 'search_knowledge':
      return searchKnowledge(args.query as string)
    case 'search_products':
      return searchProducts(args.query as string)
    case 'check_stock':
      return checkStock(args.sku as string)
    case 'get_order':
      return getOrder(args.order_number as string | undefined, args.customer_phone as string | undefined)
    case 'get_customer_orders':
      return getCustomerOrders(args.customer_id as string)
    case 'get_customer_profile':
      return getCustomerProfile(args.phone as string | undefined, args.ig_handle as string | undefined)
    case 'update_customer_profile':
      return updateCustomerProfile(args.customer_id as string, args)
    case 'escalate_to_human':
      return escalateToHuman(args.reason as string)
    default:
      return `Unknown tool: ${name}`
  }
}

function buildSystemPrompt(ctx: AgentContext, useOpus: boolean): string {
  const persona = useOpus ? OPUS_EMPATHY_PERSONA : HAIKU_SALES_PERSONA

  const parts = [persona]

  if (ctx.customerName || ctx.customerPhone) {
    parts.push(`\n## Current customer`)
    if (ctx.customerName) parts.push(`Name: ${ctx.customerName}`)
    if (ctx.customerPhone) parts.push(`Phone: ${ctx.customerPhone}`)
    if (ctx.customerId) parts.push(`ID: ${ctx.customerId}`)
  }

  if (ctx.conversationSummary) {
    parts.push(`\n## Conversation summary (from previous messages)\n${ctx.conversationSummary}`)
  }

  return parts.join('\n')
}

function estimateCost(model: ModelId, tokensIn: number, tokensOut: number): number {
  if (model === MODELS.opus) {
    return (tokensIn / 1_000_000) * 15 + (tokensOut / 1_000_000) * 75
  }
  return (tokensIn / 1_000_000) * 0.80 + (tokensOut / 1_000_000) * 4.0
}

export async function runAgentTurn(
  customerMessage: string,
  ctx: AgentContext,
): Promise<AgentTurn> {
  const startTime = Date.now()
  const client = getAnthropicClient()

  const classification = await classifyMessage(customerMessage)
  const model = classification.useOpus ? MODELS.opus : MODELS.haiku
  const systemPrompt = buildSystemPrompt(ctx, classification.useOpus)

  const messages: Anthropic.Messages.MessageParam[] = [
    ...ctx.history.map((h) => ({
      role: h.role as 'user' | 'assistant',
      content: h.content,
    })),
    { role: 'user', content: customerMessage },
  ]

  const toolCalls: AgentTurn['toolCalls'] = []
  let agentUsedEscalate = false
  let ragFoundResults = false
  let totalTokensIn = 0
  let totalTokensOut = 0

  let response = await client.messages.create({
    model,
    max_tokens: 1024,
    system: [
      {
        type: 'text',
        text: systemPrompt,
        cache_control: { type: 'ephemeral' },
      },
    ],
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

    for (const toolBlock of toolUseBlocks) {
      const result = await executeTool(
        toolBlock.name,
        toolBlock.input as Record<string, unknown>,
      )

      toolCalls.push({
        tool: toolBlock.name,
        args: toolBlock.input as Record<string, unknown>,
        result,
      })

      if (toolBlock.name === 'escalate_to_human') agentUsedEscalate = true
      if (toolBlock.name === 'search_knowledge' && !result.includes('No relevant knowledge'))
        ragFoundResults = true

      toolResults.push({
        type: 'tool_result',
        tool_use_id: toolBlock.id,
        content: result,
      })
    }

    messages.push({ role: 'assistant', content: response.content })
    messages.push({ role: 'user', content: toolResults })

    response = await client.messages.create({
      model,
      max_tokens: 1024,
      system: [
        {
          type: 'text',
          text: systemPrompt,
          cache_control: { type: 'ephemeral' },
        },
      ],
      tools: ALL_TOOLS,
      messages,
    })

    totalTokensIn += response.usage.input_tokens
    totalTokensOut += response.usage.output_tokens
  }

  const textBlocks = response.content.filter(
    (b): b is Anthropic.Messages.TextBlock => b.type === 'text',
  )
  const reply = textBlocks.map((b) => b.text).join('\n') || 'عذراً، مش قادرة أرد دلوقتي. ممكن حد من الفريق يساعدك.'

  const confidence = computeConfidence(classification, agentUsedEscalate, ragFoundResults)
  const costUsd = estimateCost(model, totalTokensIn, totalTokensOut)

  return {
    reply,
    classification,
    model,
    confidence,
    autoSend: confidence === 'high' && !['return', 'complaint'].includes(classification.intent),
    toolCalls,
    tokensIn: totalTokensIn,
    tokensOut: totalTokensOut,
    costUsd,
    latencyMs: Date.now() - startTime,
  }
}
