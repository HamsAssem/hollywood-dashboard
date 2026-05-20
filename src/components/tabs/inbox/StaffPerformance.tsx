'use client'

import { useCallback, useEffect, useState } from 'react'
import { COLORS } from '@/lib/constants'

type StaffStat = {
  name: string
  sent: number
  reviewed: number
}

type Props = {
  open: boolean
  onClose: () => void
}

export default function StaffPerformance({ open, onClose }: Props) {
  const [stats, setStats] = useState<StaffStat[]>([])
  const [loading, setLoading] = useState(false)

  const fetchStats = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/inbox/staff-stats', { cache: 'no-store' })
      const json = await res.json()
      if (json.success) setStats(json.data)
    } catch { /* non-fatal */ }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    if (open) fetchStats()
  }, [open, fetchStats])

  if (!open) return null

  const total = stats.reduce((s, x) => s + x.sent + x.reviewed, 0)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.4)' }}
      onClick={onClose}
    >
      <div
        className="rounded-xl shadow-xl w-full max-w-lg p-6"
        style={{ background: COLORS.card }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[16px] font-bold" style={{ color: COLORS.text }}>
            Staff Performance — Today
          </h2>
          <button
            onClick={onClose}
            className="text-[18px] cursor-pointer px-2"
            style={{ color: COLORS.muted }}
          >
            ×
          </button>
        </div>

        {loading ? (
          <p className="text-[13px] py-8 text-center" style={{ color: COLORS.muted }}>
            Loading...
          </p>
        ) : stats.length === 0 || total === 0 ? (
          <p className="text-[13px] py-8 text-center" style={{ color: COLORS.muted }}>
            No staff activity recorded today. Select a staff member and start responding to see stats here.
          </p>
        ) : (
          <div className="space-y-3">
            {stats.map((s) => {
              const actions = s.sent + s.reviewed
              const pct = total > 0 ? Math.round((actions / total) * 100) : 0
              return (
                <div key={s.name}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[13px] font-semibold" style={{ color: COLORS.text }}>
                      {s.name}
                    </span>
                    <span className="text-[12px]" style={{ color: COLORS.muted }}>
                      {actions} actions ({pct}%)
                    </span>
                  </div>
                  <div className="flex gap-4 text-[11px] mb-1.5" style={{ color: COLORS.muted }}>
                    <span>Messages sent: <strong style={{ color: COLORS.text }}>{s.sent}</strong></span>
                    <span>Drafts reviewed: <strong style={{ color: COLORS.text }}>{s.reviewed}</strong></span>
                  </div>
                  <div className="w-full h-2 rounded-full" style={{ background: '#f1f5f9' }}>
                    <div
                      className="h-2 rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        background: '#6366f1',
                        minWidth: actions > 0 ? '8px' : '0',
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
