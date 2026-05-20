/**
 * BB Chat Agent — Terminal Test Mode
 *
 * Pretend you're a customer. See what the agent would reply.
 * Tests the full pipeline: classifier → model selection → RAG → tools → reply.
 *
 * Usage:
 *   npm run test:agent
 */

import { createInterface } from 'node:readline'
import { resolve } from 'node:path'
import { config as loadEnv } from 'dotenv'

loadEnv({ path: resolve(process.cwd(), '.env.local') })

import { runAgentTurn, type AgentContext } from '../src/lib/chat/loop'

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
})

const ctx: AgentContext = {
  customerName: undefined,
  customerPhone: '201012345678',
  customerId: undefined,
  conversationSummary: undefined,
  history: [],
}

let totalCost = 0
let processing = false

rl.on('close', () => {
  if (!processing) {
    console.log(`\n\x1b[33mSession total cost: $${totalCost.toFixed(5)}\x1b[0m`)
    process.exit(0)
  }
})

function prompt(): void {
  if (!process.stdin.readable) {
    console.log(`\n\x1b[33mSession total cost: $${totalCost.toFixed(5)}\x1b[0m`)
    process.exit(0)
    return
  }
  rl.question('\n\x1b[36mCustomer (You):\x1b[0m ', async (input) => {
    const trimmed = input.trim()
    if (!trimmed) return prompt()

    if (trimmed.toLowerCase() === '/quit' || trimmed.toLowerCase() === '/exit') {
      console.log(`\n\x1b[33mSession total cost: $${totalCost.toFixed(5)}\x1b[0m`)
      console.log('👋 Bye!')
      rl.close()
      process.exit(0)
    }

    if (trimmed.toLowerCase() === '/reset') {
      ctx.history = []
      ctx.conversationSummary = undefined
      console.log('\x1b[33m[conversation reset]\x1b[0m')
      return prompt()
    }

    if (trimmed.toLowerCase() === '/cost') {
      console.log(`\x1b[33mSession total cost: $${totalCost.toFixed(5)}\x1b[0m`)
      return prompt()
    }

    try {
      processing = true
      const turn = await runAgentTurn(trimmed, ctx)

      console.log('')
      console.log(
        `\x1b[90m[classifier] intent=${turn.classification.intent}, sentiment=${turn.classification.sentiment}, confidence=${turn.classification.confidence} → ${turn.model.includes('opus') ? 'opus-4-6' : 'haiku-4-5'}${turn.classification.useOpus ? ' (escalated)' : ''}\x1b[0m`,
      )

      if (turn.toolCalls.length > 0) {
        const toolNames = turn.toolCalls.map((t) => t.tool).join(', ')
        console.log(`\x1b[90m[tools used] ${toolNames}\x1b[0m`)
        for (const tc of turn.toolCalls) {
          const preview = tc.result.slice(0, 120).replace(/\n/g, ' ')
          console.log(`\x1b[90m  → ${tc.tool}(${JSON.stringify(tc.args).slice(0, 60)}): ${preview}...\x1b[0m`)
        }
      } else {
        console.log('\x1b[90m[tools used] none\x1b[0m')
      }

      console.log(
        `\x1b[90m[tokens] in=${turn.tokensIn.toLocaleString()} out=${turn.tokensOut.toLocaleString()}  cost=$${turn.costUsd.toFixed(5)}  latency=${turn.latencyMs}ms\x1b[0m`,
      )
      console.log(
        `\x1b[90m[confidence] ${turn.confidence}${turn.autoSend ? ' → auto-send' : ' → ⚠ REVIEW QUEUE'}\x1b[0m`,
      )
      console.log('')

      const lines = turn.reply.split('\n')
      for (const line of lines) {
        console.log(`\x1b[32m🤖 Agent:\x1b[0m ${line}`)
      }

      ctx.history.push({ role: 'user', content: trimmed })
      ctx.history.push({ role: 'assistant', content: turn.reply })
      totalCost += turn.costUsd
    } catch (err) {
      console.error(`\x1b[31m✗ Error: ${err instanceof Error ? err.message : err}\x1b[0m`)
    } finally {
      processing = false
    }

    if (!process.stdin.readable) {
      console.log(`\n\x1b[33mSession total cost: $${totalCost.toFixed(5)}\x1b[0m`)
      process.exit(0)
      return
    }
    prompt()
  })
}

console.log('')
console.log('╔═══════════════════════════════════════════════════════════╗')
console.log('║  BB Chat Agent — Terminal Test Mode                      ║')
console.log('║  Pretend you\'re a customer. Type anything.               ║')
console.log('║  Commands: /reset (new convo), /cost, /quit              ║')
console.log('╚═══════════════════════════════════════════════════════════╝')
console.log('')

prompt()
