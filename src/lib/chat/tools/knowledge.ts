import { getChatServerClient } from '../supabase-server'
import { embedOne } from '../embeddings'
import type Anthropic from '@anthropic-ai/sdk'

export const knowledgeToolDef: Anthropic.Messages.Tool = {
  name: 'search_knowledge',
  description:
    'Search the Beauty Bar knowledge base for FAQ answers, policies (returns, shipping, payment), and brand guidelines. Use this before answering any policy question.',
  input_schema: {
    type: 'object' as const,
    properties: {
      query: {
        type: 'string',
        description:
          'What to search for. Use the customer\'s language. Examples: "return policy lipstick", "shipping cost alexandria", "سياسة الاستبدال"',
      },
    },
    required: ['query'],
  },
}

export async function searchKnowledge(
  query: string,
): Promise<string> {
  const embedding = await embedOne(query, 'query')
  const supabase = getChatServerClient()

  const { data, error } = await supabase.rpc('search_knowledge', {
    query_embedding: `[${embedding.join(',')}]`,
    match_count: 3,
    min_similarity: 0.4,
  })

  if (error) return `Error searching knowledge base: ${error.message}`
  if (!data || data.length === 0) return 'No relevant knowledge found for this query.'

  return data
    .map(
      (r: { title: string; content: string; source: string; similarity: number }) =>
        `[${r.source}] ${r.title} (relevance: ${(r.similarity * 100).toFixed(0)}%)\n${r.content}`,
    )
    .join('\n\n---\n\n')
}
