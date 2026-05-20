const VOYAGE_API_URL = 'https://api.voyageai.com/v1/embeddings'
const VOYAGE_MODEL = 'voyage-3-lite'
const EMBEDDING_DIM = 512
const BATCH_SIZE = 128

export type EmbeddingInputType = 'document' | 'query'

export interface EmbeddingResult {
  embedding: number[]
  tokens: number
}

export async function embedTexts(
  texts: string[],
  inputType: EmbeddingInputType = 'document'
): Promise<EmbeddingResult[]> {
  const apiKey = process.env.VOYAGE_API_KEY
  if (!apiKey) {
    throw new Error('VOYAGE_API_KEY is not set. Get one at https://www.voyageai.com')
  }
  if (texts.length === 0) return []

  const results: EmbeddingResult[] = []

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE)

    const response = await fetch(VOYAGE_API_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        input: batch,
        model: VOYAGE_MODEL,
        input_type: inputType,
      }),
    })

    if (!response.ok) {
      const errBody = await response.text()
      throw new Error(`Voyage API error ${response.status}: ${errBody}`)
    }

    const data = await response.json() as {
      data: Array<{ embedding: number[]; index: number }>
      usage: { total_tokens: number }
    }

    const perItemTokens = data.usage.total_tokens / batch.length
    const sorted = [...data.data].sort((a, b) => a.index - b.index)

    for (const item of sorted) {
      results.push({
        embedding: item.embedding,
        tokens: Math.round(perItemTokens),
      })
    }
  }

  return results
}

export async function embedOne(text: string, inputType: EmbeddingInputType = 'query'): Promise<number[]> {
  const [result] = await embedTexts([text], inputType)
  return result.embedding
}

export function estimateEmbeddingCostUsd(tokens: number): number {
  return (tokens / 1_000_000) * 0.02
}

export { EMBEDDING_DIM, VOYAGE_MODEL }
