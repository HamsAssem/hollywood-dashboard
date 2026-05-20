import type { Classification } from './classifier'

export function computeConfidence(
  classification: Classification,
  agentUsedEscalate: boolean,
  ragFoundResults: boolean,
): 'high' | 'medium' | 'low' {
  if (agentUsedEscalate) return 'low'

  if (classification.intent === 'return' || classification.intent === 'complaint') return 'medium'

  if (classification.sentiment === 'angry') return 'medium'

  if (classification.confidence === 'low') return 'low'

  if (
    (classification.intent === 'product_q' || classification.intent === 'price_q') &&
    !ragFoundResults
  ) {
    return 'medium'
  }

  return classification.confidence
}

export function shouldAutoSend(confidence: 'high' | 'medium' | 'low', intent: string): boolean {
  if (confidence === 'low') return false
  if (confidence === 'medium') return false
  if (intent === 'return' || intent === 'complaint') return false
  return true
}
