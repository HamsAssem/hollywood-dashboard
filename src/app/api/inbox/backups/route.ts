import { NextResponse } from 'next/server'
import { getPublicServerClient } from '@/lib/chat/supabase-server'

export const dynamic = 'force-dynamic'

const BUCKET = 'chat-backups'

type BackupFile = {
  name: string
  customerName: string
  path: string
  url: string
  size: number
}

type BackupDay = {
  date: string
  files: BackupFile[]
}

// GET /api/inbox/backups — list all backup files grouped by date
export async function GET() {
  try {
    const pub = getPublicServerClient()

    const { data: folders, error: fErr } = await pub.storage
      .from(BUCKET)
      .list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } })
    if (fErr) {
      if (fErr.message.includes('not found') || fErr.message.includes('does not exist')) {
        return NextResponse.json({ success: true, data: [] })
      }
      throw fErr
    }

    const result: BackupDay[] = []

    for (const folder of folders ?? []) {
      if (!folder.name) continue
      const { data: files, error: filesErr } = await pub.storage
        .from(BUCKET)
        .list(folder.name, { limit: 500, sortBy: { column: 'name', order: 'asc' } })
      if (filesErr) continue

      const csvFiles = (files ?? []).filter((f) => f.name.endsWith('.csv'))
      if (csvFiles.length === 0) continue

      const mapped: BackupFile[] = csvFiles.map((f) => {
        const filePath = folder.name + '/' + f.name
        const { data: urlData } = pub.storage.from(BUCKET).getPublicUrl(filePath, { download: true })

        // Filename is phone number or latin name: "201000602822.csv" or "all_customers_backup.csv"
        const raw = f.name.replace(/\.csv$/, '').replace(/_/g, ' ')
        // If it's all digits, format as phone; otherwise show as name
        const isPhone = /^\d+$/.test(raw.replace(/\s/g, ''))
        const customerName = isPhone ? ('+' + raw.replace(/\s/g, '')) : raw

        return {
          name: f.name,
          customerName,
          path: filePath,
          url: urlData.publicUrl,
          size: f.metadata?.size ?? 0,
        }
      })

      result.push({ date: folder.name, files: mapped })
    }

    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    console.error('[backups/list]', err)
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
