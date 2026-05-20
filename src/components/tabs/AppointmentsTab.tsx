'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { COLORS } from '@/lib/constants'
import { useTenantOptional } from '@/context/TenantContext'

interface Appointment {
  id: string
  order_id: string | null
  order_name: string | null
  customer_phone: string | null
  customer_name: string | null
  conversation_id: string | null
  status: string
  delivery_date: string | null   // appointment date
  delivery_time: string | null   // appointment time
  delivery_location: string | null // clinic branch
  created_at: string
  updated_at: string
}

// Backend status enum kept intact — these map to columns in the appointments backend
// you'll wire up later. UI labels below are clinic-friendly aliases.
type ActionStatus = 'delivered' | 'canceled' | 'paid' | 'fulfilled'

const STATUS_BADGES: Record<string, { label: string; color: string; bg: string }> = {
  confirmed:     { label: 'Confirmed',     color: '#0284c7', bg: '#e0f2fe' },
  date_selected: { label: 'Date Selected', color: '#7c3aed', bg: '#f5f3ff' },
  time_selected: { label: 'Time Selected', color: '#7c3aed', bg: '#f5f3ff' },
  completed:     { label: 'Completed',     color: '#059669', bg: '#ecfdf5' },
  delivered:     { label: 'Attended',      color: '#059669', bg: '#d1fae5' },
  canceled:      { label: 'Canceled',      color: '#dc2626', bg: '#fee2e2' },
  paid:          { label: 'Paid',          color: '#d97706', bg: '#fef3c7' },
  fulfilled:     { label: 'Checked Out',   color: '#059669', bg: '#d1fae5' },
}

const ACTION_BUTTONS: { status: ActionStatus; label: string; icon: string; color: string }[] = [
  { status: 'delivered',  label: 'Attended',    icon: '✅', color: '#059669' },
  { status: 'canceled',   label: 'Canceled',    icon: '❌', color: '#dc2626' },
  { status: 'paid',       label: 'Paid',        icon: '💰', color: '#d97706' },
  { status: 'fulfilled',  label: 'Checked Out', icon: '🏥', color: '#7c3aed' },
]

const PER_PAGE = 50

export default function AppointmentsTab() {
  const tenant = useTenantOptional()
  // Only subscribe to realtime if the active tenant uses the Supabase
  // connector. REST/mock tenants don't have a channel to listen on.
  const realtimeEnabled = tenant?.connectors.appointments?.kind === 'supabase'
  const realtimeTable = realtimeEnabled
    ? (tenant!.connectors.appointments as { kind: 'supabase'; table: string }).table
    : null
  const [orders, setOrders] = useState<Appointment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState('all')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [totalAll, setTotalAll] = useState(0)
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({})
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  const fetchOrders = useCallback(async (p = page) => {
    try {
      const params = new URLSearchParams({
        page: String(p),
        per_page: String(PER_PAGE),
      })
      if (filterStatus !== 'all') params.set('status', filterStatus)
      if (searchQuery.trim()) params.set('q', searchQuery.trim())
      if (dateFrom) params.set('date_from', dateFrom)
      if (dateTo) params.set('date_to', dateTo)

      const res = await fetch(`/api/inbox/orders?${params}`, { cache: 'no-store' })
      const json = await res.json()
      if (!json.success) throw new Error(json.error)
      setOrders(json.data)
      setTotalPages(json.pagination?.totalPages ?? 1)
      setTotalCount(json.pagination?.total ?? json.data.length)
      setTotalAll(json.totalAll ?? json.data.length)
      setStatusCounts(json.statusCounts ?? {})
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [filterStatus, searchQuery, dateFrom, dateTo, page])

  // Fetch when filters or page change
  useEffect(() => {
    setLoading(true)
    fetchOrders(page)
  }, [page, filterStatus, dateFrom, dateTo]) // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced search
  const handleSearchChange = useCallback((value: string) => {
    setSearchQuery(value)
    if (searchDebounce.current) clearTimeout(searchDebounce.current)
    searchDebounce.current = setTimeout(() => {
      setPage(1)
      setLoading(true)
      // fetchOrders will be triggered by page change or we call it directly
    }, 400)
  }, [])

  // Trigger fetch when searchQuery settles (after debounce sets page=1)
  useEffect(() => {
    if (!loading) return
    fetchOrders(page)
  }, [searchQuery]) // eslint-disable-line react-hooks/exhaustive-deps

  // Realtime updates — only when the active tenant uses Supabase.
  useEffect(() => {
    if (!realtimeEnabled || !realtimeTable) return
    let cancelled = false
    const debouncedRefetch = () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current)
      refetchTimer.current = setTimeout(() => { if (!cancelled) fetchOrders(page) }, 500)
    }
    const channel = supabase
      .channel('appointments-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: realtimeTable }, debouncedRefetch)
      .subscribe()
    return () => { cancelled = true; if (refetchTimer.current) clearTimeout(refetchTimer.current); supabase.removeChannel(channel) }
  }, [fetchOrders, page, realtimeEnabled, realtimeTable])

  // Cleanup
  useEffect(() => {
    return () => {
      if (searchDebounce.current) clearTimeout(searchDebounce.current)
    }
  }, [])

  const updateStatus = async (orderId: string, status: ActionStatus) => {
    setUpdatingId(orderId)
    try {
      const res = await fetch('/api/inbox/orders', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ order_id: orderId, status }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error)
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setUpdatingId(null)
    }
  }

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    } catch { return iso }
  }

  const badge = (status: string) => {
    const cfg = STATUS_BADGES[status] ?? { label: status, color: '#64748b', bg: '#f1f5f9' }
    return (
      <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: 12, fontSize: 12, fontWeight: 600, color: cfg.color, backgroundColor: cfg.bg }}>
        {cfg.label}
      </span>
    )
  }

  const handleStatusFilter = (value: string) => {
    setFilterStatus(value)
    setPage(1)
  }

  const filterOptions = [
    { value: 'all', label: `All (${totalAll})` },
    { value: 'confirmed', label: `Confirmed (${statusCounts['confirmed'] ?? 0})` },
    { value: 'completed', label: `Completed (${statusCounts['completed'] ?? 0})` },
    { value: 'delivered', label: `Attended (${statusCounts['delivered'] ?? 0})` },
    { value: 'paid', label: `Paid (${statusCounts['paid'] ?? 0})` },
    { value: 'fulfilled', label: `Checked Out (${statusCounts['fulfilled'] ?? 0})` },
    { value: 'canceled', label: `Canceled (${statusCounts['canceled'] ?? 0})` },
  ]

  const clearFilters = () => {
    setSearchQuery('')
    setDateFrom('')
    setDateTo('')
    setFilterStatus('all')
    setPage(1)
  }

  const hasActiveFilters = searchQuery || dateFrom || dateTo

  // Pagination range
  const pageRange = useMemo(() => {
    const range: number[] = []
    const start = Math.max(1, page - 2)
    const end = Math.min(totalPages, page + 2)
    for (let i = start; i <= end; i++) range.push(i)
    return range
  }, [page, totalPages])

  const startItem = (page - 1) * PER_PAGE + 1
  const endItem = Math.min(page * PER_PAGE, totalCount)

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ fontSize: 22, fontWeight: 700, color: COLORS.text, margin: 0 }}>Appointments</h2>
        <button onClick={() => { setLoading(true); fetchOrders(page) }} style={{ padding: '6px 16px', borderRadius: 8, border: `1px solid ${COLORS.border}`, background: COLORS.card, cursor: 'pointer', fontSize: 13 }}>Refresh</button>
      </div>

      {/* Search & Date Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 280px', minWidth: 200 }}>
          <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 16, color: COLORS.muted }}>
            {'🔍'}
          </span>
          <input
            type="text"
            placeholder="Search appointment, patient, phone, branch..."
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            style={{
              width: '100%', padding: '8px 12px 8px 36px', borderRadius: 8,
              border: `1px solid ${COLORS.border}`, fontSize: 14, outline: 'none',
              background: COLORS.card,
            }}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label style={{ fontSize: 13, color: COLORS.muted, fontWeight: 500 }}>From:</label>
          <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1) }}
            style={{ padding: '7px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, fontSize: 13, outline: 'none' }} />
          <label style={{ fontSize: 13, color: COLORS.muted, fontWeight: 500 }}>To:</label>
          <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1) }}
            style={{ padding: '7px 10px', borderRadius: 8, border: `1px solid ${COLORS.border}`, fontSize: 13, outline: 'none' }} />
        </div>
        {hasActiveFilters && (
          <button onClick={clearFilters} style={{
            padding: '6px 14px', borderRadius: 8, border: 'none',
            background: '#fee2e2', color: '#dc2626', fontSize: 13, fontWeight: 500, cursor: 'pointer',
          }}>
            Clear Filters
          </button>
        )}
      </div>

      {/* Status filter bar */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {filterOptions.map((f) => (
          <button key={f.value} onClick={() => handleStatusFilter(f.value)} style={{
            padding: '5px 14px', borderRadius: 20,
            border: `1px solid ${filterStatus === f.value ? COLORS.purple : COLORS.border}`,
            background: filterStatus === f.value ? '#f5f3ff' : COLORS.card,
            color: filterStatus === f.value ? COLORS.purple : COLORS.muted,
            fontWeight: filterStatus === f.value ? 600 : 400, fontSize: 13, cursor: 'pointer',
          }}>
            {f.label}
          </button>
        ))}
      </div>

      {/* Results info */}
      {!loading && totalCount > 0 && (
        <div style={{ fontSize: 13, color: COLORS.muted, marginBottom: 12 }}>
          Showing {startItem}–{endItem} of {totalCount} appointments
        </div>
      )}

      {error && (<div style={{ padding: 12, background: '#fee2e2', color: '#dc2626', borderRadius: 8, marginBottom: 16, fontSize: 13 }}>{error}</div>)}
      {loading && (<div style={{ textAlign: 'center', padding: 40, color: COLORS.muted }}>Loading appointments...</div>)}

      {!loading && orders.length === 0 && (
        <div style={{ textAlign: 'center', padding: 60, color: COLORS.muted }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>{'📅'}</div>
          <div style={{ fontSize: 16 }}>{hasActiveFilters ? 'No appointments match your search' : 'No appointments found'}</div>
          {hasActiveFilters && (<div style={{ fontSize: 13, marginTop: 4 }}>Try adjusting your search or date filters</div>)}
          {!hasActiveFilters && (<div style={{ fontSize: 13, marginTop: 4 }}>Appointments booked via WhatsApp will appear here once the backend is connected.</div>)}
        </div>
      )}

      {!loading && orders.length > 0 && (
        <>
          <div style={{ overflowX: 'auto', borderRadius: 12, border: `1px solid ${COLORS.border}` }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  <th style={thStyle}>Ref</th>
                  <th style={thStyle}>Patient</th>
                  <th style={thStyle}>Phone</th>
                  <th style={thStyle}>Status</th>
                  <th style={thStyle}>Appointment Date</th>
                  <th style={thStyle}>Appointment Time</th>
                  <th style={thStyle}>Branch</th>
                  <th style={thStyle}>Booked</th>
                  <th style={{ ...thStyle, minWidth: 300 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} style={{ borderTop: `1px solid ${COLORS.border}`, background: updatingId === order.id ? '#fefce8' : COLORS.card, transition: 'background 0.2s' }}>
                    <td style={tdStyle}><span style={{ fontWeight: 600 }}>{order.order_name ?? '—'}</span></td>
                    <td style={tdStyle}>{order.customer_name ?? '—'}</td>
                    <td style={tdStyle}><span style={{ fontFamily: 'monospace', fontSize: 12 }}>{order.customer_phone ?? '—'}</span></td>
                    <td style={tdStyle}>{badge(order.status)}</td>
                    <td style={tdStyle}>{order.delivery_date ?? '—'}</td>
                    <td style={tdStyle}>{order.delivery_time ?? '—'}</td>
                    <td style={{ ...tdStyle, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{order.delivery_location ?? '—'}</td>
                    <td style={tdStyle}>{formatDate(order.created_at)}</td>
                    <td style={{ ...tdStyle, minWidth: 300 }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'nowrap' }}>
                        {ACTION_BUTTONS.map((btn) => (
                          <button key={btn.status} disabled={updatingId === order.id || order.status === btn.status} onClick={() => updateStatus(order.id, btn.status)}
                            style={{
                              padding: '3px 10px', borderRadius: 6,
                              border: `1px solid ${order.status === btn.status ? btn.color : COLORS.border}`,
                              background: order.status === btn.status ? btn.color : COLORS.card,
                              color: order.status === btn.status ? '#fff' : btn.color,
                              fontSize: 11, fontWeight: 600,
                              cursor: order.status === btn.status ? 'default' : 'pointer',
                              opacity: updatingId === order.id ? 0.5 : 1,
                            }}>
                            {btn.icon} {btn.label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, marginTop: 20, marginBottom: 20 }}>
              <button
                disabled={page === 1}
                onClick={() => setPage(1)}
                style={paginationBtn(false, page === 1)}
              >
                {'«'}
              </button>
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                style={paginationBtn(false, page === 1)}
              >
                {'‹'}
              </button>
              {pageRange[0] > 1 && <span style={{ padding: '0 4px', color: COLORS.muted }}>...</span>}
              {pageRange.map((p) => (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  style={paginationBtn(p === page, false)}
                >
                  {p}
                </button>
              ))}
              {pageRange[pageRange.length - 1] < totalPages && <span style={{ padding: '0 4px', color: COLORS.muted }}>...</span>}
              <button
                disabled={page === totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                style={paginationBtn(false, page === totalPages)}
              >
                {'›'}
              </button>
              <button
                disabled={page === totalPages}
                onClick={() => setPage(totalPages)}
                style={paginationBtn(false, page === totalPages)}
              >
                {'»'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

const paginationBtn = (active: boolean, disabled: boolean): React.CSSProperties => ({
  padding: '6px 12px',
  borderRadius: 8,
  border: `1px solid ${active ? COLORS.purple : COLORS.border}`,
  background: active ? COLORS.purple : COLORS.card,
  color: active ? '#fff' : disabled ? '#cbd5e1' : COLORS.text,
  fontWeight: active ? 700 : 500,
  fontSize: 13,
  cursor: disabled ? 'default' : 'pointer',
  opacity: disabled ? 0.5 : 1,
  minWidth: 36,
  textAlign: 'center',
})

const thStyle: React.CSSProperties = {
  padding: '10px 12px', textAlign: 'left', fontWeight: 600,
  color: '#64748b', fontSize: 12, textTransform: 'uppercase',
  letterSpacing: '0.5px', whiteSpace: 'nowrap',
}

const tdStyle: React.CSSProperties = {
  padding: '10px 12px', verticalAlign: 'middle', whiteSpace: 'nowrap',
}
