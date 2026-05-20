# BB Chat Agent — Knowledge Base

This folder holds the brain of the chat agent. Each markdown file here becomes searchable knowledge the agent uses to answer customers.

## How it works

1. You write/edit files here (plain markdown, Arabic or English or both)
2. You run `npm run ingest:knowledge`
3. The script reads every file, splits it into chunks, generates embeddings, and upserts them into `chat.knowledge_chunks` in Supabase
4. The agent immediately has access to the updated knowledge on the next customer message

## File conventions

- **One topic per file** — `faq.md`, `returns.md`, `shipping.md`, etc.
- **Use `##` headings to split sections** — each heading becomes its own chunk, so the agent can retrieve specific answers instead of the whole file
- **Keep each section focused and self-contained** — the agent reads the chunk alone, without context from neighboring sections
- **Arabic, English, or both** — the embedding model handles all three

## Example structure

```markdown
---
source: faq
priority: 10
tags: [common, arabic, english]
---

## كيف أطلب منتج؟

عشان تطلبي منتج من بيوتي بار، ابعتي لنا:
1. اسم المنتج أو صورته
2. العنوان بالتفصيل
3. رقم موبايل للتأكيد

هنأكد الأوردر في خلال دقيقتين ⏰

## How do I place an order?

To order from Beauty Bar, send us:
1. Product name or photo
2. Full address
3. Phone number for confirmation

We'll confirm within 2 minutes.
```

## Frontmatter fields (optional)

| Field | What it does | Default |
|---|---|---|
| `source` | Which category (faq, return_policy, shipping, payment, product_general, brand, staff_training, other) | `other` |
| `priority` | Higher = more important, nudges ranking when scores are tied | `0` |
| `tags` | Array of tags for filtering | `[]` |
| `language` | `ar`, `en`, or `both` | `both` |

## What NOT to put here

- ❌ Customer data or phone numbers
- ❌ API keys or secrets
- ❌ Huge product catalogs (those go in `chat.products` via a separate sync)
- ❌ Full legal documents — summarize them into the rules that matter to customers

## Running the ingest script

```bash
# After editing any file:
npm run ingest:knowledge

# Script output:
# ✓ faq.md — 8 chunks embedded
# ✓ returns.md — 5 chunks embedded
# ✓ shipping.md — 12 chunks embedded
# Done — 25 chunks total, 3 files, $0.0002 spent
```

The script is **idempotent** — running it multiple times is safe. Unchanged files are skipped.
