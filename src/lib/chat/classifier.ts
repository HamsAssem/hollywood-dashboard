import { getAnthropicClient, MODELS } from './anthropic'

export type Intent =
  | 'greeting'
  | 'product_q'
  | 'price_q'
  | 'order_placement'
  | 'order_tracking'
  | 'complaint'
  | 'return'
  | 'thanks'
  | 'other'

export type Sentiment = 'positive' | 'neutral' | 'negative' | 'angry'
export type Confidence = 'high' | 'medium' | 'low'

export interface Classification {
  intent: Intent
  sentiment: Sentiment
  confidence: Confidence
  useOpus: boolean
  reason: string
}

const CLASSIFIER_PROMPT = `You classify customer messages for an Egyptian beauty/cosmetics store (Beauty Bar Egypt).

Return valid JSON only, no other text. Schema:
{
  "intent": "greeting" | "product_q" | "price_q" | "order_placement" | "order_tracking" | "complaint" | "return" | "thanks" | "other",
  "sentiment": "positive" | "neutral" | "negative" | "angry",
  "confidence": "high" | "medium" | "low",
  "useOpus": true/false,
  "reason": "<one line why>"
}

Rules:
- Set useOpus=true ONLY for: complaints, returns, angry sentiment, or ambiguous cases needing empathy.
- Egyptian Arabic, Arabizi, English, and mixed messages are all expected.
- "بكام" / "كام سعره" / "how much" → price_q
- Photos with price questions → price_q
- "فين أوردري" / "where is my order" → order_tracking
- "مش عاجبني" / "عايز أرجع" / "مش زي الصورة" → return
- "شكراً" / "thanks" / "تمام" with no follow-up → thanks
- Greetings include: hi, hello, أهلاً, مرحبا, السلام عليكم, هاي`

export async function classifyMessage(
  message: string,
  hasMedia: boolean = false,
): Promise<Classification> {
  const client = getAnthropicClient()

  const userMsg = hasMedia
    ? `[Customer sent a photo with text]: ${message || '(no text, just a photo)'}`
    : message

  const response = await client.messages.create({
    model: MODELS.classifier,
    max_tokens: 150,
    system: CLASSIFIER_PROMPT,
    messages: [{ role: 'user', content: `Classify this customer message:\n\n${userMsg}` }],
  })

  let text =
    response.content[0].type === 'text' ? response.content[0].text : ''

  // Strip markdown code blocks if present (model sometimes wraps JSON in ```json ... ```)
  const codeBlockMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  if (codeBlockMatch) text = codeBlockMatch[1]
  text = text.trim()

  try {
    const parsed = JSON.parse(text) as Classification
    return {
      intent: parsed.intent ?? 'other',
      sentiment: parsed.sentiment ?? 'neutral',
      confidence: parsed.confidence ?? 'medium',
      useOpus: parsed.useOpus ?? false,
      reason: parsed.reason ?? '',
    }
  } catch {
    console.error(`[classifier] Failed to parse JSON: ${text.slice(0, 200)}`)
    return {
      intent: 'other',
      sentiment: 'neutral',
      confidence: 'low',
      useOpus: false,
      reason: 'Failed to parse classifier output',
    }
  }
}
