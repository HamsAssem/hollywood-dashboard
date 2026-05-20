import Anthropic from '@anthropic-ai/sdk'

let cached: Anthropic | null = null

export function getAnthropicClient(): Anthropic {
  if (cached) return cached
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set. Get one at https://console.anthropic.com')
  cached = new Anthropic({ apiKey })
  return cached
}

export const MODELS = {
  classifier: 'claude-haiku-4-5-20251001',
  haiku: 'claude-haiku-4-5-20251001',
  opus: 'claude-opus-4-6',
} as const

export type ModelId = (typeof MODELS)[keyof typeof MODELS]
