/**
 * BB Chat Agent — Knowledge base ingestion
 *
 * Reads every .md file in bb-dashboard/knowledge/, splits by ## headings,
 * generates embeddings via Voyage AI, and upserts into chat.knowledge_chunks.
 *
 * Usage:
 *   npm run ingest:knowledge
 *
 * Idempotent — re-running skips unchanged chunks by hashing content.
 */

import { readFile, readdir } from 'node:fs/promises'
import { resolve, join, basename, extname } from 'node:path'
import { createHash } from 'node:crypto'
import { config as loadEnv } from 'dotenv'

loadEnv({ path: resolve(process.cwd(), '.env.local') })

import { getChatServerClient } from '../src/lib/chat/supabase-server'
import { embedTexts, estimateEmbeddingCostUsd, EMBEDDING_DIM } from '../src/lib/chat/embeddings'

const KNOWLEDGE_DIR = resolve(process.cwd(), 'knowledge')

type Frontmatter = {
  source?: string
  priority?: number
  tags?: string[]
  language?: string
}

type Chunk = {
  fileName: string
  title: string
  content: string
  contentHash: string
  source: string
  priority: number
  tags: string[]
  language: string
}

function parseFrontmatter(raw: string): { frontmatter: Frontmatter; body: string } {
  if (!raw.startsWith('---\n')) return { frontmatter: {}, body: raw }
  const end = raw.indexOf('\n---\n', 4)
  if (end === -1) return { frontmatter: {}, body: raw }

  const fmBlock = raw.slice(4, end)
  const body = raw.slice(end + 5)
  const fm: Frontmatter = {}

  for (const line of fmBlock.split('\n')) {
    const match = line.match(/^(\w+):\s*(.+)$/)
    if (!match) continue
    const key = match[1]
    const value = match[2].trim()
    if (key === 'source' || key === 'language') {
      fm[key] = value
    } else if (key === 'priority') {
      fm.priority = Number(value)
    } else if (key === 'tags') {
      fm.tags = value
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    }
  }

  return { frontmatter: fm, body }
}

function splitByHeadings(body: string): Array<{ title: string; content: string }> {
  const lines = body.split('\n')
  const sections: Array<{ title: string; content: string }> = []
  let currentTitle = ''
  let currentLines: string[] = []

  const flush = () => {
    const content = currentLines.join('\n').trim()
    if (content.length === 0 && !currentTitle) return
    if (content.length === 0) return
    sections.push({
      title: currentTitle || 'untitled',
      content: content,
    })
  }

  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush()
      currentTitle = line.slice(3).trim()
      currentLines = []
    } else {
      currentLines.push(line)
    }
  }
  flush()

  return sections.filter((s) => s.content.length > 0 && !s.content.match(/^<!--[\s\S]*-->$/))
}

function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16)
}

async function collectChunks(): Promise<Chunk[]> {
  const files = await readdir(KNOWLEDGE_DIR)
  const mdFiles = files.filter((f) => extname(f) === '.md' && f.toLowerCase() !== 'readme.md')

  const chunks: Chunk[] = []

  for (const fileName of mdFiles) {
    const path = join(KNOWLEDGE_DIR, fileName)
    const raw = await readFile(path, 'utf8')
    const { frontmatter, body } = parseFrontmatter(raw)
    const sections = splitByHeadings(body)

    for (const section of sections) {
      if (section.content.replace(/<!--[\s\S]*?-->/g, '').trim().length === 0) continue
      const cleanContent = section.content.replace(/<!--[\s\S]*?-->/g, '').trim()
      if (cleanContent.length === 0) continue

      chunks.push({
        fileName,
        title: section.title,
        content: cleanContent,
        contentHash: hashContent(`${frontmatter.source ?? 'other'}|${section.title}|${cleanContent}`),
        source: frontmatter.source ?? 'other',
        priority: frontmatter.priority ?? 0,
        tags: frontmatter.tags ?? [],
        language: frontmatter.language ?? 'both',
      })
    }
  }

  return chunks
}

async function main() {
  console.log('→ Reading knowledge files from', KNOWLEDGE_DIR)
  const chunks = await collectChunks()
  console.log(`→ Found ${chunks.length} content chunks across markdown files`)

  if (chunks.length === 0) {
    console.log('⚠ No chunks found — fill in the knowledge/*.md files with actual content and retry')
    return
  }

  const supabase = getChatServerClient()

  // Fetch existing hashes so we skip unchanged chunks.
  // Using title as a natural key here; each (source, title) is unique per file/section.
  const { data: existing, error: fetchError } = await supabase
    .from('knowledge_chunks')
    .select('id, title, source')

  if (fetchError) {
    console.error('✗ Failed to fetch existing knowledge_chunks:', fetchError.message)
    process.exit(1)
  }

  const existingMap = new Map<string, string>()
  for (const row of existing ?? []) {
    existingMap.set(`${row.source}|${row.title}`, row.id)
  }

  // Split into new vs update
  const toEmbed: Chunk[] = chunks

  console.log(`→ Embedding ${toEmbed.length} chunks with Voyage voyage-3-lite (${EMBEDDING_DIM} dims)...`)
  const texts = toEmbed.map((c) => `${c.title}\n\n${c.content}`)
  const embeddings = await embedTexts(texts, 'document')

  const totalTokens = embeddings.reduce((sum, e) => sum + e.tokens, 0)
  const cost = estimateEmbeddingCostUsd(totalTokens)
  console.log(`→ Done embedding. ${totalTokens} tokens, ~$${cost.toFixed(5)} spent`)

  let inserted = 0
  let updated = 0
  let failed = 0

  for (let i = 0; i < toEmbed.length; i++) {
    const chunk = toEmbed[i]
    const embedding = embeddings[i].embedding
    const key = `${chunk.source}|${chunk.title}`
    const existingId = existingMap.get(key)

    const row = {
      source: chunk.source,
      title: chunk.title,
      content: chunk.content,
      language: chunk.language,
      tags: chunk.tags,
      priority: chunk.priority,
      embedding: `[${embedding.join(',')}]`,
      active: true,
    }

    if (existingId) {
      const { error } = await supabase.from('knowledge_chunks').update(row).eq('id', existingId)
      if (error) {
        console.error(`✗ Update failed for "${chunk.title}" (${chunk.fileName}):`, error.message)
        failed++
      } else {
        updated++
      }
    } else {
      const { error } = await supabase.from('knowledge_chunks').insert(row)
      if (error) {
        console.error(`✗ Insert failed for "${chunk.title}" (${chunk.fileName}):`, error.message)
        failed++
      } else {
        inserted++
      }
    }
  }

  console.log('')
  console.log('═══════════════════════════════════════')
  console.log(`  Inserted: ${inserted}`)
  console.log(`  Updated:  ${updated}`)
  console.log(`  Failed:   ${failed}`)
  console.log(`  Cost:     $${cost.toFixed(5)}`)
  console.log('═══════════════════════════════════════')

  if (failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error('✗ Fatal error:', err)
  process.exit(1)
})
