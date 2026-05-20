'use client'

import { useCallback, useEffect, useState } from 'react'
import { COLORS } from '@/lib/constants'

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

type Props = {
  open: boolean
  onClose: () => void
}

export default function BackupPanel({ open, onClose }: Props) {
  const [days, setDays] = useState<BackupDay[]>([])
  const [loading, setLoading] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const fetchBackups = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/inbox/backups', { cache: 'no-store' })
      if (!res.ok) {
        setError('Failed to load backups (HTTP ' + res.status + ')')
        return
      }
      const json = await res.json()
      if (json.success) {
        setDays(json.data)
      } else {
        setError(json.error || 'Failed to load backups')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) fetchBackups()
  }, [open, fetchBackups])

  const handleBackupNow = async () => {
    setBackingUp(true)
    setError(null)
    try {
      const res = await fetch('/api/inbox/backup', { cache: 'no-store' })
      if (!res.ok) {
        const text = await res.text().catch(() => 'No details')
        setError('Backup failed (HTTP ' + res.status + '): ' + text.slice(0, 200))
        return
      }
      const json = await res.json()
      if (json.success) {
        await fetchBackups()
      } else {
        setError('Backup failed: ' + (json.error || 'Unknown error'))
      }
    } catch (e) {
      setError('Backup error: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setBackingUp(false)
    }
  }

  const formatSize = (bytes: number): string => {
    if (!bytes || bytes === 0) return '--'
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  }

  if (!open) return null

  const q = search.trim().toLowerCase()

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.4)' }}
      onClick={onClose}
    >
      <div
        className="rounded-xl shadow-xl w-full max-w-2xl max-h-[80vh] flex flex-col"
        style={{ background: COLORS.card }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b" style={{ borderColor: COLORS.border }}>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[16px] font-bold" style={{ color: COLORS.text }}>
              Chat Backups
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={handleBackupNow}
                disabled={backingUp}
                className="px-3 py-1.5 text-[12px] font-medium rounded-lg text-white cursor-pointer disabled:opacity-50"
                style={{ background: '#059669' }}
              >
                {backingUp ? 'Running...' : (String.fromCodePoint(0x1F4BE) + ' Backup Now')}
              </button>
              <button
                onClick={onClose}
                className="text-[18px] cursor-pointer px-2"
                style={{ color: COLORS.muted }}
              >
                {String.fromCodePoint(0x2715)}
              </button>
            </div>
          </div>
          <p className="text-[12px]" style={{ color: COLORS.muted }}>
            Daily backup at 12:00 AM (midnight UTC). One CSV per customer with all their messages, name, phone, and conversation details.
          </p>
          {/* Search */}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name or phone number..."
            className="mt-2 w-full text-[12px] px-3 py-1.5 rounded-md outline-none"
            style={{ background: '#f8fafc', border: '1px solid ' + COLORS.border }}
          />
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div
              className="mb-4 px-4 py-3 rounded-lg text-[12px]"
              style={{ background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' }}
            >
              <strong>Error:</strong> {error}
            </div>
          )}

          {loading && (
            <div className="text-center py-8">
              <p className="text-[13px]" style={{ color: COLORS.muted }}>Loading backups...</p>
            </div>
          )}

          {!loading && days.length === 0 && !error && (
            <div className="text-center py-8">
              <p className="text-[32px] mb-2">{String.fromCodePoint(0x1F4C2)}</p>
              <p className="text-[14px] font-medium" style={{ color: COLORS.text }}>No backups yet</p>
              <p className="text-[12px] mt-1" style={{ color: COLORS.muted }}>
                Click &quot;Backup Now&quot; to create your first backup.
              </p>
            </div>
          )}

          {!loading && days.map((day) => {
            const masterFile = day.files.find((f) => f.name === 'all_customers_backup.csv')
            const customerFiles = day.files.filter((f) => f.name !== 'all_customers_backup.csv')
            const filtered = q
              ? customerFiles.filter((f) => f.customerName.toLowerCase().includes(q))
              : customerFiles
            return (
              <div key={day.date} className="mb-6">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-[14px] font-bold" style={{ color: COLORS.text }}>
                    {String.fromCodePoint(0x1F4C5)} {day.date}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full" style={{ background: '#f1f5f9', color: COLORS.muted }}>
                    {customerFiles.length} customers
                  </span>
                </div>

                {/* Master file - all customers in one CSV */}
                {masterFile && !q && (
                  <div
                    className="flex items-center justify-between gap-3 px-3 py-3 rounded-lg mb-3"
                    style={{ background: '#eef2ff', border: '1.5px solid #6366f1' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-[18px]">{String.fromCodePoint(0x1F4CA)}</span>
                      <div className="min-w-0">
                        <p className="text-[13px] font-bold" style={{ color: '#4338ca' }}>
                          All Customers (Master File)
                        </p>
                        <p className="text-[10px]" style={{ color: COLORS.muted }}>
                          Every customer with their full chat in one row each {' \u2022 '} {formatSize(masterFile.size)}
                        </p>
                      </div>
                    </div>
                    <a
                      href={masterFile.url}
                      download={masterFile.name}
                      className="px-3 py-1.5 text-[11px] font-semibold rounded-md flex-shrink-0 no-underline text-white"
                      style={{ background: '#6366f1' }}
                    >
                      {String.fromCodePoint(0x2B07)} Download All
                    </a>
                  </div>
                )}

                {/* Individual customer files */}
                {filtered.length > 0 && (
                  <div className="space-y-1.5">
                    {filtered.map((file) => (
                      <div
                        key={file.path}
                        className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg"
                        style={{ background: '#f8fafc', border: '1px solid ' + COLORS.border }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-[16px]">{String.fromCodePoint(0x1F464)}</span>
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold truncate" style={{ color: COLORS.text }}>
                              {file.customerName}
                            </p>
                            <p className="text-[10px]" style={{ color: COLORS.muted }}>
                              {formatSize(file.size)}
                            </p>
                          </div>
                        </div>
                        <a
                          href={file.url}
                          download={file.name}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-md flex-shrink-0 no-underline"
                          style={{ background: '#eef2ff', color: '#4338ca' }}
                        >
                          {String.fromCodePoint(0x2B07)} Download
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {filtered.length === 0 && q && (
                  <p className="text-[12px] text-center py-4" style={{ color: COLORS.muted }}>
                    No customers matching &quot;{search}&quot;
                  </p>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
