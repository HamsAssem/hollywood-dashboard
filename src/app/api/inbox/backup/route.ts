import { NextResponse } from 'next/server'
import { getChatServerClient, getPublicServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const BUCKET = 'chat-backups'
const CRON_SECRET = process.env.CRON_SECRET

export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const isCron = url.searchParams.get('cron') === '1'
    if (isCron && CRON_SECRET) {
      const authHeader = req.headers.get('authorization')
      if (authHeader !== 'Bearer ' + CRON_SECRET) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
      }
    }

    const chat = getChatServerClient()
    const pub = getPublicServerClient()

    // 1. Fetch all conversations
    const { data: convRows, error: convErr } = await chat
      .from('conversations')
      .select('id, customer_id, channel, status, priority, summary, last_message_at')
      .order('last_message_at', { ascending: false })
      .limit(10000)
    if (convErr) throw new Error('conversations: ' + convErr.message)

    // 2. Fetch all customer profiles
    const { data: custRows, error: custErr } = await chat
      .from('customer_profiles')
      .select('id, name, phone, ig_handle, tags, lifetime_orders, lifetime_value_egp, notes')
      .limit(10000)
    if (custErr) throw new Error('customers: ' + custErr.message)

    // 3. Fetch all messages (paginated)
    const allMessages: Record<string, unknown>[] = []
    let msgOffset = 0
    const MSG_PAGE = 5000
    while (true) {
      const { data: batch, error: msgErr } = await chat
        .from('messages')
        .select('id, conversation_id, role, content, created_at')
        .order('created_at', { ascending: true })
        .range(msgOffset, msgOffset + MSG_PAGE - 1)
      if (msgErr) throw new Error('messages: ' + msgErr.message)
      if (!batch || batch.length === 0) break
      allMessages.push(...batch)
      if (batch.length < MSG_PAGE) break
      msgOffset += MSG_PAGE
    }

    // 4. Build lookup maps
    const customerById = new Map<string, Record<string, unknown>>()
    for (const c of custRows ?? []) {
      customerById.set(c.id, c)
    }

    const convToCustomer = new Map<string, string>()
    const convsByCustomer = new Map<string, Record<string, unknown>[]>()
    for (const conv of convRows ?? []) {
      convToCustomer.set(conv.id, conv.customer_id)
      if (!convsByCustomer.has(conv.customer_id)) convsByCustomer.set(conv.customer_id, [])
      convsByCustomer.get(conv.customer_id)!.push(conv)
    }

    const msgsByCustomer = new Map<string, Record<string, unknown>[]>()
    for (const msg of allMessages) {
      const convId = msg.conversation_id as string
      const custId = convToCustomer.get(convId)
      if (!custId) continue
      if (!msgsByCustomer.has(custId)) msgsByCustomer.set(custId, [])
      msgsByCustomer.get(custId)!.push(msg)
    }

    // 5. Build ONE CSV with one row per customer, entire chat in one cell
    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10)
    const folder = dateStr

    // Ensure bucket exists
    const { error: bucketErr } = await pub.storage.createBucket(BUCKET, { public: false })
    if (bucketErr && !bucketErr.message.includes('already exists')) {
      console.warn('[backup] bucket create warning:', bucketErr.message)
    }

    // Clean old files in today's folder
    const { data: oldFiles } = await pub.storage.from(BUCKET).list(folder, { limit: 500 })
    if (oldFiles && oldFiles.length > 0) {
      const paths = oldFiles.map((f) => folder + '/' + f.name)
      await pub.storage.from(BUCKET).remove(paths)
    }

    const allCustomerIds = new Set<string>()
    for (const conv of convRows ?? []) {
      allCustomerIds.add(conv.customer_id)
    }

    // Build rows: one row per customer
    const csvRows: Record<string, unknown>[] = []

    for (const custId of allCustomerIds) {
      const customer = customerById.get(custId)
      if (!customer) continue

      const msgs = msgsByCustomer.get(custId) ?? []
      const convs = convsByCustomer.get(custId) ?? []

      // Build full chat transcript: "customer: Hi | staff: Hello | customer: I want to order..."
      const chatLines = msgs.map((m) => {
        const role = String(m.role || 'unknown')
        const content = String(m.content || '').replace(/\n/g, ' ')
        const date = String(m.created_at || '')
        return '[' + date + '] ' + role + ': ' + content
      })
      const fullChat = chatLines.join('\n')

      const channels = [...new Set(convs.map((c) => c.channel))].join(', ')
      const statuses = [...new Set(convs.map((c) => c.status))].join(', ')
      const summaries = [...new Set(convs.map((c) => c.summary).filter(Boolean))].join(', ')

      csvRows.push({
        customer_name: customer.name ?? '',
        customer_phone: customer.phone ?? '',
        customer_ig: customer.ig_handle ?? '',
        customer_tags: Array.isArray(customer.tags) ? (customer.tags as string[]).join(', ') : '',
        lifetime_orders: customer.lifetime_orders ?? 0,
        lifetime_value_egp: customer.lifetime_value_egp ?? 0,
        total_messages: msgs.length,
        total_conversations: convs.length,
        channels: channels,
        status: statuses,
        summary: summaries,
        full_chat: fullChat || '(no messages)',
      })
    }

    // Upload single CSV with all customers
    const csv = toCsv(csvRows)
    const filePath = folder + '/all_customers_backup.csv'
    const buf = Buffer.from(csv, 'utf-8')

    const { error: upErr } = await pub.storage
      .from(BUCKET)
      .upload(filePath, buf, {
        contentType: 'text/csv; charset=utf-8',
        upsert: true,
      })

    if (upErr) {
      console.error('[backup] Upload failed:', upErr)
    }

    // Also upload per-customer individual files
    const perCustomerResults: { file: string; customer: string; phone: string; messages: number; error?: string }[] = []

    for (const custId of allCustomerIds) {
      const customer = customerById.get(custId)
      if (!customer) continue

      const customerName = (customer.name as string) || ''
      const customerPhone = (customer.phone as string) || ''
      const msgs = msgsByCustomer.get(custId) ?? []
      const convs = convsByCustomer.get(custId) ?? []

      // File name: "Name_Phone.csv"
      // Supabase Storage only allows ASCII in keys — use phone or latin name only
      const latinName = customerName
        .replace(/[^a-zA-Z0-9\s_-]/g, '')
        .replace(/\s+/g, '_')
        .slice(0, 40)
      const phonePart = customerPhone
        .replace(/[^0-9]/g, '')
        .slice(0, 20)
      const safeName = phonePart || latinName || custId.slice(0, 8)

      // One row with entire chat
      const chatLines = msgs.map((m) => {
        const role = String(m.role || 'unknown')
        const content = String(m.content || '').replace(/\n/g, ' ')
        const date = String(m.created_at || '')
        return '[' + date + '] ' + role + ': ' + content
      })

      const channels = [...new Set(convs.map((c) => c.channel))].join(', ')
      const statuses = [...new Set(convs.map((c) => c.status))].join(', ')
      const summaries = [...new Set(convs.map((c) => c.summary).filter(Boolean))].join(', ')

      const singleRow: Record<string, unknown>[] = [{
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_ig: customer.ig_handle ?? '',
        customer_tags: Array.isArray(customer.tags) ? (customer.tags as string[]).join(', ') : '',
        lifetime_orders: customer.lifetime_orders ?? 0,
        lifetime_value_egp: customer.lifetime_value_egp ?? 0,
        total_messages: msgs.length,
        total_conversations: convs.length,
        channels: channels,
        status: statuses,
        summary: summaries,
        full_chat: chatLines.join('\n') || '(no messages)',
      }]

      const custCsv = toCsv(singleRow)
      const custPath = folder + '/' + safeName + '.csv'
      const custBuf = Buffer.from(custCsv, 'utf-8')

      const { error: custUpErr } = await pub.storage
        .from(BUCKET)
        .upload(custPath, custBuf, {
          contentType: 'text/csv; charset=utf-8',
          upsert: true,
        })

      perCustomerResults.push({
        file: custPath,
        customer: customerName,
        phone: customerPhone,
        messages: msgs.length,
        error: custUpErr?.message,
      })
    }

    const failed = perCustomerResults.filter((r) => r.error)

    return NextResponse.json({
      success: !upErr && failed.length === 0,
      date: dateStr,
      bucket: BUCKET,
      totalCustomers: csvRows.length,
      totalMessages: allMessages.length,
      masterFile: filePath,
      perCustomerFiles: perCustomerResults.length,
      error: upErr?.message || (failed.length > 0
        ? 'Some files failed: ' + failed.map((f) => f.file + ' - ' + f.error).join('; ')
        : undefined),
    })
  } catch (err) {
    console.error('[backup] Error:', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}

function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return ''

  const keySet = new Set<string>()
  for (const row of rows) {
    for (const k of Object.keys(row)) keySet.add(k)
  }
  const keys = [...keySet]

  const escape = (val: unknown): string => {
    if (val === null || val === undefined) return ''
    const s = typeof val === 'object' ? JSON.stringify(val) : String(val)
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return '"' + s.replace(/"/g, '""') + '"'
    }
    return s
  }

  const header = keys.map(escape).join(',')
  const body = rows.map((row) => keys.map((k) => escape(row[k])).join(',')).join('\n')
  return header + '\n' + body
}
