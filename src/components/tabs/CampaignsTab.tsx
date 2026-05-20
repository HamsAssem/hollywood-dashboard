'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { COLORS } from '@/lib/constants'
import * as XLSX from 'xlsx'

interface Campaign {
  id: string; name: string; status: string; message_type: 'template' | 'custom'
  template_name: string | null; template_language: string | null; template_components: unknown[] | null
  custom_message: string | null; recipients: Array<{ name: string; phone: string }>
  total_recipients: number; sent_count: number; failed_count: number
  delivered_count?: number; read_count?: number; clicked_count?: number; orders_count?: number; revenue?: number
  send_errors: Array<{ phone: string; error: string }> | null
  scheduled_at: string | null; started_at: string | null; completed_at: string | null; created_at: string
  header_image_id: string | null
}
interface CampaignMessage {
  id: string; phone: string; customer_name: string | null; status: string
  clicked: boolean; click_payload: string | null
  delivered_at: string | null; read_at: string | null; clicked_at: string | null
  failed_at: string | null; error_message: string | null; created_at: string
  order_id: string | null; order_name: string | null; order_total: number | null; ordered_at: string | null
}
interface CampaignFunnel {
  total_recipients: number; sent: number; failed: number
  delivered: number; read: number; clicked: number; orders: number; revenue: number
}
interface Recipient { name: string; phone: string }
interface WABATemplate { name: string; language: string; status: string; category: string; components: unknown[] }
interface WAChannel { id: string; phone_number_id: string; display_name: string; phone_number: string | null; is_default: boolean }

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  draft: { bg: '#f1f5f9', text: '#475569' }, scheduled: { bg: '#eff6ff', text: '#2563eb' },
  sending: { bg: '#fef9c3', text: '#a16207' }, completed: { bg: '#f0fdf4', text: '#16a34a' },
  failed: { bg: '#fef2f2', text: '#dc2626' },
  stopped: { bg: '#fef3c7', text: '#d97706' },
}

function fmtDate(iso: string | null) {
  if (!iso) return '\u2014'
  return new Date(iso).toLocaleString('en-EG', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function parseCSV(text: string): Recipient[] {
  const lines = text.trim().split('\n'); if (lines.length < 2) return []
  const header = lines[0].toLowerCase(); const sep = header.includes('\t') ? '\t' : ','
  const cols = header.split(sep).map((c) => c.trim().replace(/['"]/g, ''))
  const nameIdx = cols.findIndex((c) => ['name', 'customer name', 'customer_name', 'full name', 'full_name'].includes(c))
  const phoneIdx = cols.findIndex((c) => ['phone', 'mobile', 'phone number', 'phone_number', 'whatsapp', 'wa_number', 'number'].includes(c))
  if (phoneIdx === -1) return []
  const recipients: Recipient[] = []
  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(sep).map((v) => v.trim().replace(/^['"]|['"]$/g, ''))
    const phone = vals[phoneIdx]?.trim(); if (!phone) continue
    recipients.push({ name: nameIdx >= 0 ? (vals[nameIdx]?.trim() || '') : '', phone })
  }
  return recipients
}

function parseExcel(data: ArrayBuffer): Recipient[] {
  const wb = XLSX.read(data, { type: 'array' }); const sheet = wb.Sheets[wb.SheetNames[0]]; if (!sheet) return []
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' }); if (rows.length === 0) return []
  const keys = Object.keys(rows[0])
  const phoneKey = keys.find((k) => ['phone', 'mobile', 'phone number', 'phone_number', 'whatsapp', 'wa_number', 'number'].includes(k.toLowerCase().trim())); if (!phoneKey) return []
  const nameKeys = ['name', 'customer name', 'customer_name', 'full name', 'full_name', 'first name', 'first_name']
  const nameKey = keys.find((k) => nameKeys.includes(k.toLowerCase().trim()))
  const lastNameKey = keys.find((k) => ['last name', 'last_name', 'surname'].includes(k.toLowerCase().trim()))
  const recipients: Recipient[] = []
  for (const row of rows) {
    const phone = String(row[phoneKey] ?? '').trim(); if (!phone) continue
    let name = nameKey ? String(row[nameKey] ?? '').trim() : ''
    if (lastNameKey) { const last = String(row[lastNameKey] ?? '').trim(); if (last) name = name ? `${name} ${last}` : last }
    recipients.push({ name, phone })
  }
  return recipients
}

function templateHasImageHeader(tpl: WABATemplate | undefined): boolean {
  if (!tpl) return false
  return (tpl.components as Array<{ type: string; format?: string }>).some((c) => c.type === 'HEADER' && c.format === 'IMAGE')
}

const CAMPAIGN_CHANNEL_ID = '2cc23681-bd8f-4524-8eb3-761c712fd071'

export default function CampaignsTab() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [detailCampaign, setDetailCampaign] = useState<Campaign | null>(null)

  const resetForm = () => { setCampaignName(''); setDiscountCode(''); setRecipients([]); setManualName(''); setManualPhone(''); setCustomMessage(''); setSelectedTemplate(''); setScheduledAt(''); setMessageType('template'); setHeaderImageFile(null); setHeaderImagePreview(null) }
  const openCreate = () => { resetForm(); setShowCreate(true) }
  const closeCreate = () => { resetForm(); setShowCreate(false) }

  const [campaignName, setCampaignName] = useState('')
  const [discountCode, setDiscountCode] = useState('')
  const [messageType, setMessageType] = useState<'template' | 'custom'>('template')
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [manualName, setManualName] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [customMessage, setCustomMessage] = useState('')
  const [templates, setTemplates] = useState<WABATemplate[]>([])
  const [selectedTemplate, setSelectedTemplate] = useState<string>('')
  const [scheduledAt, setScheduledAt] = useState('')
  const [sending, setSending] = useState(false)
  const [creating, setCreating] = useState(false)
  const [sendingId, setSendingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [headerImageFile, setHeaderImageFile] = useState<File | null>(null)
  const [headerImagePreview, setHeaderImagePreview] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const headerImgRef = useRef<HTMLInputElement | null>(null)

  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsFunnel, setAnalyticsFunnel] = useState<CampaignFunnel | null>(null)
  const [analyticsMessages, setAnalyticsMessages] = useState<CampaignMessage[]>([])
  const [matchedOrders, setMatchedOrders] = useState<Array<{ order_id: string | null; order_name: string; customer_phone: string; customer_name: string | null; status: string | null; created_at: string }>>([])
  const [showOrderMakers, setShowOrderMakers] = useState(false)

  const [searchQuery, setSearchQuery] = useState('')

  const [channels, setChannels] = useState<WAChannel[]>([])
  const [channelPhotos, setChannelPhotos] = useState<Record<string, string>>({})
  const [uploadingChannelId, setUploadingChannelId] = useState<string | null>(null)

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns', { cache: 'no-store' }); const json = await res.json()
      if (!json.success) throw new Error(json.error); setCampaigns(json.data); setError(null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    fetchCampaigns()
    const ch = supabase.channel('campaigns-live').on('postgres_changes', { event: '*', schema: 'public', table: 'campaigns' }, () => { fetchCampaigns() }).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [fetchCampaigns])

  useEffect(() => {
    if (!showCreate) return
    fetch(`/api/whatsapp/templates?channel_id=${CAMPAIGN_CHANNEL_ID}`).then((r) => r.json()).then((j) => {
      if (j.success) {
        const approved = (j.data as WABATemplate[]).filter((t) => {
          if (t.status !== 'APPROVED') return false
          const body = (t.components as Array<{ type: string; text?: string }>).find((c) => c.type === 'BODY')
          if (!body?.text) return true; return !body.text.includes('{{')
        })
        setTemplates(approved)
      }
    }).catch(() => {})
  }, [showCreate])

  useEffect(() => {
    fetch('/api/inbox/channels').then((r) => r.json()).then((j) => {
      if (j.success && j.data) {
        setChannels(j.data)
        for (const ch of j.data as WAChannel[]) {
          fetch(`/api/whatsapp/profile-photo?channel_id=${ch.id}`).then((r) => r.json()).then((pj) => {
            if (pj.success && pj.data?.profile_picture_url) setChannelPhotos((prev) => ({ ...prev, [ch.id]: pj.data.profile_picture_url }))
          }).catch(() => {})
        }
      }
    }).catch(() => {})
  }, [])

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    const isExcel = /\.(xlsx|xls)$/i.test(file.name); const reader = new FileReader()
    reader.onload = (ev) => {
      const result = ev.target?.result; if (!result) return
      const parsed = isExcel ? parseExcel(result as ArrayBuffer) : parseCSV(result as string)
      if (parsed.length === 0) { alert('Could not parse any recipients. Make sure the file has a "phone" column.'); return }
      setRecipients((prev) => { const existing = new Set(prev.map((r) => r.phone)); return [...prev, ...parsed.filter((r) => !existing.has(r.phone))] })
    }
    if (isExcel) reader.readAsArrayBuffer(file); else reader.readAsText(file); e.target.value = ''
  }
  const addManualRecipient = () => { const phone = manualPhone.trim(); if (!phone) return; if (recipients.some((r) => r.phone === phone)) { alert('This number is already in the list'); return }; setRecipients((prev) => [...prev, { name: manualName.trim(), phone }]); setManualName(''); setManualPhone('') }
  const removeRecipient = (phone: string) => { setRecipients((prev) => prev.filter((r) => r.phone !== phone)) }

  const handleHeaderImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setHeaderImageFile(file)
    const reader = new FileReader()
    reader.onload = (ev) => { if (typeof ev.target?.result === 'string') setHeaderImagePreview(ev.target.result) }
    reader.readAsDataURL(file)
  }

  const handleCreate = async () => {
    if (!campaignName.trim()) { alert('Enter a campaign name'); return }
    if (recipients.length === 0) { alert('Add at least one recipient'); return }
    if (messageType === 'template' && !selectedTemplate) { alert('Select a template'); return }
    if (messageType === 'custom' && !customMessage.trim()) { alert('Write a message'); return }
    const selTpl = templates.find((t) => t.name === selectedTemplate)
    const needsImage = templateHasImageHeader(selTpl)
    if (needsImage && !headerImageFile) { alert('This template requires a header image. Please upload one.'); return }
    setCreating(true)
    try {
      // If template has image header, upload the image first to get media ID
      let headerImageId: string | null = null
      if (needsImage && headerImageFile) {
        const imgForm = new FormData()
        imgForm.append('file', headerImageFile)
        imgForm.append('channel_id', CAMPAIGN_CHANNEL_ID)
        const imgRes = await fetch('/api/campaigns/upload-image', { method: 'POST', body: imgForm })
        const imgJson = await imgRes.json()
        if (!imgJson.success) throw new Error('Image upload failed: ' + imgJson.error)
        headerImageId = imgJson.media_id
      }

      const payload: Record<string, unknown> = { name: campaignName.trim(), message_type: messageType, recipients, scheduled_at: scheduledAt || null, discount_code: discountCode.trim() || null }
      if (messageType === 'template') {
        const tpl = templates.find((t) => t.name === selectedTemplate)
        payload.template_name = selectedTemplate; payload.template_language = tpl?.language ?? 'en'
        const autoComponents: unknown[] = []
        // Add image header component if needed
        if (headerImageId) {
          autoComponents.push({ type: 'header', parameters: [{ type: 'image', image: { id: headerImageId } }] })
        }
        if (tpl) {
          const buttons = (tpl.components as Array<{ type: string; buttons?: Array<{ type: string; example?: string | string[]; url?: string }> }>).find((c) => c.type === 'BUTTONS')
          if (buttons?.buttons) {
            buttons.buttons.forEach((btn, idx) => {
              if (btn.type === 'COPY_CODE') { autoComponents.push({ type: 'button', sub_type: 'copy_code', index: String(idx), parameters: [{ type: 'coupon_code', coupon_code: String(Array.isArray(btn.example) ? btn.example[0] : btn.example ?? '') }] }) }
            })
          }
        }
        payload.template_components = autoComponents
        if (headerImageId) payload.header_image_id = headerImageId
      } else { payload.custom_message = customMessage.trim() }
      const res = await fetch('/api/campaigns', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
      const json = await res.json(); if (!json.success) throw new Error(json.error)
      closeCreate(); fetchCampaigns()
    } catch (e) { alert(e instanceof Error ? e.message : String(e)) } finally { setCreating(false) }
  }

  const fetchAnalytics = useCallback(async (campaignId: string) => {
    setAnalyticsLoading(true)
    try {
      const res = await fetch(`/api/campaigns/analytics?campaign_id=${campaignId}`)
      const json = await res.json()
      if (json.success) {
        setAnalyticsFunnel(json.data.funnel)
        setAnalyticsMessages(json.data.messages)
        setMatchedOrders(json.data.matched_orders ?? [])
        if (json.data._debug) console.log('[campaign analytics debug]', json.data._debug)
      }
    } catch (e) {
      console.error('Failed to load analytics:', e)
    } finally {
      setAnalyticsLoading(false)
    }
  }, [])

  const openDetail = useCallback((c: Campaign) => {
    setDetailCampaign(c)
    if (c.status === 'completed' || c.status === 'sending' || c.status === 'stopped') {
      fetchAnalytics(c.id)
    } else {
      setAnalyticsFunnel(null)
      setAnalyticsMessages([])
    }
  }, [fetchAnalytics])

  // Auto-refresh analytics every 10s while viewing a completed/sending campaign
  useEffect(() => {
    if (!detailCampaign) return
    if (detailCampaign.status !== 'completed' && detailCampaign.status !== 'sending') return
    const interval = setInterval(() => { fetchAnalytics(detailCampaign.id) }, 10000)
    return () => clearInterval(interval)
  }, [detailCampaign, fetchAnalytics])

  const handleSend = async (id: string) => {
    if (!confirm('Send this campaign to all recipients now?')) return
    setSendingId(id); setSending(true)
    try {
      const res = await fetch('/api/campaigns/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ campaign_id: id }) })
      const json = await res.json(); if (!json.success) throw new Error(json.error)
      alert(`Campaign sent! ${json.data.sent} delivered, ${json.data.failed} failed.`); fetchCampaigns()
    } catch (e) { alert(e instanceof Error ? e.message : String(e)) } finally { setSending(false); setSendingId(null) }
  }

  const handleStop = async (id: string) => {
    if (!confirm('Stop sending this campaign? Messages already sent cannot be undone.')) return
    try {
      await fetch('/api/campaigns', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, status: 'stopped' }) })
      fetchCampaigns()
    } catch (e) { alert(e instanceof Error ? e.message : String(e)) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this campaign? This cannot be undone.')) return
    setDeletingId(id)
    try {
      const res = await fetch('/api/campaigns', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
      const json = await res.json(); if (!json.success) throw new Error(json.error)
      if (detailCampaign?.id === id) setDetailCampaign(null); fetchCampaigns()
    } catch (e) { alert(e instanceof Error ? e.message : String(e)) } finally { setDeletingId(null) }
  }

  const handleChannelPhotoUpload = async (channelId: string, file: File) => {
    setUploadingChannelId(channelId)
    try {
      const form = new FormData(); form.append('file', file); form.append('channel_id', channelId)
      const res = await fetch('/api/whatsapp/profile-photo', { method: 'POST', body: form })
      const json = await res.json(); if (!json.success) throw new Error(json.error)
      alert('Profile photo updated successfully!')
      const r2 = await fetch(`/api/whatsapp/profile-photo?channel_id=${channelId}`); const j2 = await r2.json()
      if (j2.success && j2.data?.profile_picture_url) setChannelPhotos((prev) => ({ ...prev, [channelId]: j2.data.profile_picture_url }))
    } catch (err) { alert(err instanceof Error ? err.message : String(err)) } finally { setUploadingChannelId(null) }
  }

  const selectedTpl = templates.find((t) => t.name === selectedTemplate)
  const showImageUpload = messageType === 'template' && selectedTemplate && templateHasImageHeader(selectedTpl)

  const inputStyle: React.CSSProperties = { width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 14, outline: 'none' }
  const btnPrimary: React.CSSProperties = { padding: '8px 20px', borderRadius: 8, border: 'none', background: '#4f46e5', color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer' }
  const btnSecondary: React.CSSProperties = { padding: '8px 20px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', color: COLORS.text, fontWeight: 500, fontSize: 14, cursor: 'pointer' }
  const btnDanger: React.CSSProperties = { padding: '4px 10px', borderRadius: 6, border: 'none', background: '#fee2e2', color: '#dc2626', fontSize: 12, cursor: 'pointer', fontWeight: 500 }
  const btnDangerLg: React.CSSProperties = { padding: '8px 20px', borderRadius: 8, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer' }

  if (loading) return (<div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}><div style={{ color: COLORS.muted, fontSize: 16 }}>Loading campaigns...</div></div>)

  if (detailCampaign) {
    const c = detailCampaign; const sc = STATUS_COLORS[c.status] || STATUS_COLORS.draft
    return (
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <button style={{ ...btnSecondary, marginBottom: 16, fontSize: 13, padding: '6px 14px' }} onClick={() => setDetailCampaign(null)}>&larr; Back to Campaigns</button>
        <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
            <div><h2 style={{ fontSize: 22, fontWeight: 700, color: COLORS.text, margin: 0 }}>{c.name}</h2><span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: sc.bg, color: sc.text, marginTop: 8 }}>{c.status}</span></div>
            <div style={{ display: 'flex', gap: 8 }}>
              {(c.status === 'draft' || c.status === 'scheduled') && (<button style={{ ...btnPrimary, opacity: (sending && sendingId === c.id) ? 0.6 : 1 }} disabled={sending && sendingId === c.id} onClick={() => handleSend(c.id)}>{sending && sendingId === c.id ? 'Sending...' : 'Send Now'}</button>)}
              {c.status === 'sending' && (<button style={{ ...btnDangerLg }} onClick={() => handleStop(c.id)}>Stop Sending</button>)}
              <button style={{ ...btnDangerLg, opacity: deletingId === c.id ? 0.6 : 1 }} disabled={deletingId === c.id} onClick={() => handleDelete(c.id)}>{deletingId === c.id ? 'Deleting...' : 'Delete'}</button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Type</div><div style={{ fontSize: 15, fontWeight: 500 }}>{c.message_type === 'template' ? `Template: ${c.template_name}` : 'Custom Message'}</div></div>
            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Recipients</div><div style={{ fontSize: 15, fontWeight: 500 }}>{c.total_recipients}</div></div>
            <div style={{ padding: 14, background: '#f0fdf4', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Sent</div><div style={{ fontSize: 15, fontWeight: 500, color: COLORS.green }}>{c.sent_count}</div></div>
            <div style={{ padding: 14, background: c.failed_count > 0 ? '#fef2f2' : '#f8fafc', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Failed</div><div style={{ fontSize: 15, fontWeight: 500, color: c.failed_count > 0 ? COLORS.red : COLORS.text }}>{c.failed_count}</div></div>
            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Created</div><div style={{ fontSize: 14 }}>{fmtDate(c.created_at)}</div></div>
            {c.scheduled_at && (<div style={{ padding: 14, background: '#eff6ff', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Scheduled For</div><div style={{ fontSize: 14 }}>{fmtDate(c.scheduled_at)}</div></div>)}
            {c.started_at && (<div style={{ padding: 14, background: '#f8fafc', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Started</div><div style={{ fontSize: 14 }}>{fmtDate(c.started_at)}</div></div>)}
            {c.completed_at && (<div style={{ padding: 14, background: '#f8fafc', borderRadius: 8 }}><div style={{ fontSize: 12, color: COLORS.muted, fontWeight: 600, marginBottom: 4 }}>Completed</div><div style={{ fontSize: 14 }}>{fmtDate(c.completed_at)}</div></div>)}
          </div>

          {/* ─── Send Errors ─────────────────────────────────────────────── */}
          {(() => {
            // Combine send_errors from campaign + failed messages from analytics
            const errList: Array<{ phone: string; error: string }> = []
            if (c.send_errors) errList.push(...c.send_errors)
            // Add failed campaign_messages not already in errList
            const errPhones = new Set(errList.map((e) => e.phone))
            for (const m of analyticsMessages) {
              if (m.status === 'failed' && !errPhones.has(m.phone)) {
                errList.push({ phone: m.phone, error: m.error_message || 'Failed to send' })
              }
            }
            // Also check: recipients not in campaign_messages at all = never attempted or failed silently
            if (analyticsMessages.length > 0 && c.failed_count > errList.length) {
              const sentPhones = new Set(analyticsMessages.map((m) => m.phone))
              for (const r of (c.recipients || [])) {
                const p = r.phone
                if (!sentPhones.has(p) && !errPhones.has(p)) {
                  errList.push({ phone: p, error: 'Skipped — dedup or rate limit' })
                  errPhones.add(p)
                }
              }
            }
            if (errList.length === 0) return null
            return (
              <div style={{ marginBottom: 24, background: '#fef2f2', borderRadius: 10, border: '1px solid #fecaca', overflow: 'hidden' }}>
                <div style={{ padding: '10px 16px', borderBottom: '1px solid #fecaca' }}>
                  <span style={{ fontSize: 14, fontWeight: 600, color: '#991b1b' }}>Failed Messages ({errList.length})</span>
                </div>
                <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                  {errList.map((e, idx) => (
                    <div key={idx} style={{ padding: '8px 16px', borderTop: idx > 0 ? '1px solid #fecaca22' : 'none', display: 'flex', gap: 12, fontSize: 13 }}>
                      <span style={{ fontWeight: 500, color: '#991b1b', minWidth: 130, fontFamily: 'monospace', flexShrink: 0 }}>{e.phone}</span>
                      <span style={{ color: '#b91c1c' }}>{e.error}</span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })()}

          {/* ─── Analytics Funnel ─────────────────────────────────────────── */}
          {(c.status === 'completed' || c.status === 'sending' || c.status === 'stopped') && (
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: COLORS.text, margin: 0 }}>Campaign Analytics</h3>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button style={{ ...btnSecondary, fontSize: 12, padding: '4px 12px' }} onClick={async () => {
                    try {
                      await fetch('/api/campaigns/attribute-order?backfill=true')
                      fetchAnalytics(c.id)
                    } catch {}
                  }}>Sync Orders</button>
                  <button style={{ ...btnSecondary, fontSize: 12, padding: '4px 12px' }} onClick={() => fetchAnalytics(c.id)}>Refresh</button>
                </div>
              </div>
              {analyticsLoading && !analyticsFunnel ? (
                <div style={{ padding: 20, textAlign: 'center', color: COLORS.muted, fontSize: 14 }}>Loading analytics...</div>
              ) : analyticsFunnel ? (() => {
                const f = analyticsFunnel
                const pct = (n: number, base: number) => base > 0 ? `${Math.round((n / base) * 100)}%` : '0%'
                const funnelSteps = [
                  { label: 'Sent', value: f.sent, color: '#3b82f6', bg: '#eff6ff' },
                  { label: 'Delivered', value: f.delivered, color: '#8b5cf6', bg: '#f5f3ff' },
                  { label: 'Read', value: f.read, color: '#06b6d4', bg: '#ecfeff' },
                  { label: 'Orders', value: f.orders, color: '#10b981', bg: '#ecfdf5' },
                ]
                const maxVal = Math.max(f.sent, 1)
                return (
                  <div>
                    {/* Funnel bars */}
                    <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
                      {funnelSteps.map((step) => (
                        <div key={step.label} onClick={step.label === 'Orders' && step.value > 0 ? () => setShowOrderMakers(true) : undefined} style={{ flex: 1, padding: 12, background: step.bg, borderRadius: 10, textAlign: 'center', border: `1px solid ${step.color}22`, cursor: step.label === 'Orders' && step.value > 0 ? 'pointer' : 'default', transition: 'transform 0.1s', ...(step.label === 'Orders' && step.value > 0 ? { ':hover': { transform: 'scale(1.02)' } } : {}) }}>
                          <div style={{ fontSize: 22, fontWeight: 700, color: step.color }}>{step.value}</div>
                          <div style={{ fontSize: 11, fontWeight: 600, color: step.color, marginTop: 2 }}>{step.label}{step.label === 'Orders' && step.value > 0 ? ' 👆' : ''}</div>
                          <div style={{ fontSize: 10, color: COLORS.muted, marginTop: 2 }}>{pct(step.value, f.sent)} of sent</div>
                        </div>
                      ))}
                      {f.revenue > 0 && (
                        <div style={{ flex: 1, padding: 12, background: '#f0fdf4', borderRadius: 10, textAlign: 'center', border: '1px solid #10b98122' }}>
                          <div style={{ fontSize: 22, fontWeight: 700, color: '#059669' }}>EGP {f.revenue.toLocaleString()}</div>
                          <div style={{ fontSize: 11, fontWeight: 600, color: '#059669', marginTop: 2 }}>Revenue</div>
                        </div>
                      )}
                    </div>
                    {/* Visual funnel bar chart */}
                    <div style={{ padding: 16, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                      {funnelSteps.map((step) => {
                        const widthPct = Math.max((step.value / maxVal) * 100, 2)
                        return (
                          <div key={step.label} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                            <div style={{ width: 70, fontSize: 12, fontWeight: 600, color: COLORS.muted, textAlign: 'right' }}>{step.label}</div>
                            <div style={{ flex: 1, height: 20, background: '#e2e8f0', borderRadius: 4, overflow: 'hidden' }}>
                              <div style={{ height: '100%', width: `${widthPct}%`, background: step.color, borderRadius: 4, transition: 'width 0.5s ease' }} />
                            </div>
                            <div style={{ width: 50, fontSize: 12, fontWeight: 500, color: COLORS.text }}>{step.value}</div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })() : null}
            </div>
          )}

          {/* ─── Order Makers Popup ──────────────────────────────────────── */}
          {showOrderMakers && (() => {
            // Combine orders from both campaign_messages and matched_orders
            const seenOrderIds = new Set<string>()
            const allOrders: Array<{ name: string; phone: string; order: string }> = []

            // From campaign_messages (attributed)
            for (const m of analyticsMessages) {
              if (!m.order_id) continue
              if (seenOrderIds.has(m.order_id)) continue
              seenOrderIds.add(m.order_id)
              allOrders.push({ name: m.customer_name || '—', phone: m.phone, order: m.order_name || m.order_id || '—' })
            }
            // From matched_orders (bb_whatsapp_orders cross-reference)
            for (const o of matchedOrders) {
              const oid = o.order_id || o.order_name || ''
              if (oid && seenOrderIds.has(oid)) continue
              if (oid) seenOrderIds.add(oid)
              allOrders.push({ name: o.customer_name || '—', phone: o.customer_phone, order: o.order_name || o.order_id || '—' })
            }

            return (
              <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setShowOrderMakers(false)}>
                <div style={{ background: '#fff', borderRadius: 12, padding: 24, maxWidth: 550, width: '90%', maxHeight: '70vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }} onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: COLORS.text }}>Order Makers ({allOrders.length})</h3>
                    <button onClick={() => setShowOrderMakers(false)} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: COLORS.muted, padding: '0 4px' }}>✕</button>
                  </div>
                  {allOrders.length === 0 ? (
                    <div style={{ padding: 20, textAlign: 'center', color: COLORS.muted }}>No orders yet</div>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ background: '#f0fdf4' }}>
                          <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#059669' }}>Customer</th>
                          <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#059669' }}>Phone</th>
                          <th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: '#059669' }}>Order</th>
                        </tr>
                      </thead>
                      <tbody>
                        {allOrders.map((o, i) => (
                          <tr key={i} style={{ borderTop: '1px solid #dcfce7' }}>
                            <td style={{ padding: '8px 12px', fontWeight: 500 }}>{o.name}</td>
                            <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 11 }}>{o.phone}</td>
                            <td style={{ padding: '8px 12px', fontWeight: 600, color: '#16a34a' }}>{o.order}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )
          })()}

          {/* ─── Message Tracking Table ───────────────────────────────────── */}
          {analyticsMessages.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>Message Tracking ({analyticsMessages.length})</h3>
              <div style={{ maxHeight: 300, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', position: 'sticky', top: 0 }}>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Name</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Phone</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center', fontWeight: 600, color: COLORS.muted }}>Status</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Delivered</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Read</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Order</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analyticsMessages.map((m) => {
                      const statusColor: Record<string, string> = { sent: '#3b82f6', delivered: '#8b5cf6', read: '#06b6d4', failed: '#dc2626' }
                      return (
                        <tr key={m.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '6px 10px' }}>{m.customer_name || '—'}</td>
                          <td style={{ padding: '6px 10px', fontFamily: 'monospace', fontSize: 11 }}>{m.phone}</td>
                          <td style={{ padding: '6px 10px', textAlign: 'center' }}>
                            <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 600, background: `${statusColor[m.status] || '#94a3b8'}18`, color: statusColor[m.status] || '#94a3b8' }}>{m.status}</span>
                          </td>
                          <td style={{ padding: '6px 10px', fontSize: 11, color: COLORS.muted }}>{m.delivered_at ? fmtDate(m.delivered_at) : '—'}</td>
                          <td style={{ padding: '6px 10px', fontSize: 11, color: COLORS.muted }}>{m.read_at ? fmtDate(m.read_at) : '—'}</td>
                          <td style={{ padding: '6px 10px', fontSize: 11, color: m.order_name ? '#16a34a' : COLORS.muted, fontWeight: m.order_name ? 600 : 400 }}>{m.order_name ? `${m.order_name} (${m.order_total?.toLocaleString()} EGP)` : '—'}</td>
                          <td style={{ padding: '6px 10px', fontSize: 11, color: '#dc2626' }}>{m.error_message || ''}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {c.message_type === 'custom' && c.custom_message && (<div style={{ marginBottom: 24 }}><h3 style={{ fontSize: 15, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>Message Content</h3><div style={{ padding: 14, background: '#f8fafc', borderRadius: 8, whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.5 }}>{c.custom_message}</div></div>)}
          {c.send_errors && c.send_errors.length > 0 && (<div style={{ marginBottom: 24 }}><h3 style={{ fontSize: 15, fontWeight: 600, color: COLORS.red, marginBottom: 8 }}>Failed Deliveries ({c.send_errors.length})</h3><div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #fecaca', borderRadius: 8 }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}><thead><tr style={{ background: '#fef2f2' }}><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.red }}>Phone</th><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.red }}>Error</th></tr></thead><tbody>{c.send_errors.map((err, i) => (<tr key={i} style={{ borderTop: '1px solid #fecaca' }}><td style={{ padding: '6px 12px', fontFamily: 'monospace' }}>{err.phone}</td><td style={{ padding: '6px 12px', color: COLORS.muted }}>{err.error}</td></tr>))}</tbody></table></div></div>)}
          <div><h3 style={{ fontSize: 15, fontWeight: 600, color: COLORS.text, marginBottom: 8 }}>Recipients ({c.recipients.length})</h3><div style={{ maxHeight: 400, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8 }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}><thead><tr style={{ background: '#f8fafc', position: 'sticky', top: 0 }}><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>#</th><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Name</th><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Phone</th></tr></thead><tbody>{c.recipients.map((r, i) => (
              <tr key={i} style={{ borderTop: '1px solid #f1f5f9' }}><td style={{ padding: '6px 12px', color: COLORS.muted }}>{i + 1}</td><td style={{ padding: '6px 12px' }}>{r.name || '\u2014'}</td><td style={{ padding: '6px 12px', fontFamily: 'monospace', fontSize: 11 }}>{r.phone}</td></tr>
            ))}</tbody></table></div></div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div><h2 style={{ fontSize: 22, fontWeight: 700, color: COLORS.text, margin: 0 }}>Campaigns</h2><p style={{ color: COLORS.muted, fontSize: 14, margin: '4px 0 0' }}>Send WhatsApp messages to multiple customers at once</p></div>
        <button style={btnPrimary} onClick={openCreate}>+ Create Campaign</button>
      </div>
      {error && (<div style={{ padding: 12, background: '#fef2f2', borderRadius: 8, color: '#dc2626', marginBottom: 16, fontSize: 14 }}>{error}</div>)}

      {showCreate && (
        <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: 24, marginBottom: 24, boxShadow: '0 1px 3px rgba(0,0,0,.06)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}><h3 style={{ fontSize: 18, fontWeight: 600, color: COLORS.text, margin: 0 }}>New Campaign</h3><button style={btnSecondary} onClick={closeCreate}>Cancel</button></div>
          <div style={{ marginBottom: 16 }}><label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Campaign Name</label><input style={inputStyle} placeholder="e.g. Eid Sale 2026" value={campaignName} onChange={(e) => setCampaignName(e.target.value)} /></div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Recipients ({recipients.length})</label>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px dashed #cbd5e1' }}><input ref={fileRef} type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" style={{ display: 'none' }} onChange={handleFileUpload} /><button style={{ ...btnSecondary, fontSize: 13, padding: '6px 14px' }} onClick={() => fileRef.current?.click()}>Upload Excel / CSV</button><span style={{ color: COLORS.muted, fontSize: 13 }}>File must have a &quot;phone&quot; column. &quot;name&quot; column is optional</span></div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}><input style={{ ...inputStyle, flex: 1 }} placeholder="Name (optional)" value={manualName} onChange={(e) => setManualName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addManualRecipient()} /><input style={{ ...inputStyle, flex: 1 }} placeholder="Phone number (e.g. 01012345678)" value={manualPhone} onChange={(e) => setManualPhone(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addManualRecipient()} /><button style={{ ...btnSecondary, whiteSpace: 'nowrap', fontSize: 13, padding: '6px 14px' }} onClick={addManualRecipient}>Add</button></div>
            {recipients.length > 0 && (<div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}><thead><tr style={{ background: '#f8fafc' }}><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>#</th><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Name</th><th style={{ padding: '8px 12px', textAlign: 'left', fontWeight: 600, color: COLORS.muted }}>Phone</th><th style={{ padding: '8px 12px' }}></th></tr></thead><tbody>{recipients.map((r, i) => (<tr key={r.phone} style={{ borderTop: '1px solid #f1f5f9' }}><td style={{ padding: '6px 12px', color: COLORS.muted }}>{i + 1}</td><td style={{ padding: '6px 12px' }}>{r.name || '\u2014'}</td><td style={{ padding: '6px 12px', fontFamily: 'monospace' }}>{r.phone}</td><td style={{ padding: '6px 12px', textAlign: 'right' }}><button style={btnDanger} onClick={() => removeRecipient(r.phone)}>Remove</button></td></tr>))}</tbody></table></div>)}
          </div>
          <div style={{ marginBottom: 16 }}><label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Message Type</label><div style={{ display: 'flex', gap: 8 }}><button style={{ ...btnSecondary, background: messageType === 'template' ? '#eef2ff' : '#fff', borderColor: messageType === 'template' ? '#4f46e5' : '#e2e8f0', color: messageType === 'template' ? '#4f46e5' : COLORS.text }} onClick={() => setMessageType('template')}>Meta Template</button><button style={{ ...btnSecondary, background: messageType === 'custom' ? '#eef2ff' : '#fff', borderColor: messageType === 'custom' ? '#4f46e5' : '#e2e8f0', color: messageType === 'custom' ? '#4f46e5' : COLORS.text }} onClick={() => setMessageType('custom')}>Custom Message</button></div></div>
          {messageType === 'template' && (<div style={{ marginBottom: 16 }}><label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Select Template</label>{templates.length === 0 ? (<p style={{ color: COLORS.muted, fontSize: 13 }}>Loading templates...</p>) : (<select style={{ ...inputStyle, cursor: 'pointer' }} value={selectedTemplate} onChange={(e) => { setSelectedTemplate(e.target.value); setHeaderImageFile(null); setHeaderImagePreview(null) }}><option value="">Choose a template...</option>{templates.map((t) => (<option key={`${t.name}:${t.language}`} value={t.name}>{t.name} ({t.language}) {'\u2014'} {t.category}</option>))}</select>)}{selectedTemplate && (<div style={{ marginTop: 8, padding: 10, background: '#f8fafc', borderRadius: 8, fontSize: 13 }}><strong>Template preview:</strong>{' '}{(() => { const tpl = templates.find((t) => t.name === selectedTemplate); if (!tpl) return '\u2014'; const bodyComp = (tpl.components as Array<{ type: string; text?: string }>).find((c) => c.type === 'BODY'); return bodyComp?.text || 'No body text' })()}</div>)}</div>)}

          {/* Header Image Upload - shown when template has IMAGE header */}
          {showImageUpload && (
            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Header Image (required for this template)</label>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center', padding: 16, background: '#f8fafc', borderRadius: 8, border: '1px dashed #cbd5e1' }}>
                {headerImagePreview ? (
                  <div style={{ position: 'relative' }}>
                    <img src={headerImagePreview} alt="Header" style={{ width: 120, height: 80, objectFit: 'cover', borderRadius: 8, border: '1px solid #e2e8f0' }} />
                    <button onClick={() => { setHeaderImageFile(null); setHeaderImagePreview(null) }} style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: '50%', border: 'none', background: '#dc2626', color: '#fff', fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{'\u00D7'}</button>
                  </div>
                ) : (
                  <div>
                    <input ref={headerImgRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleHeaderImageSelect} />
                    <button style={{ ...btnSecondary, fontSize: 13, padding: '8px 16px' }} onClick={() => headerImgRef.current?.click()}>Choose Image</button>
                    <p style={{ fontSize: 12, color: COLORS.muted, marginTop: 6 }}>Recommended: 1080x1080px or similar square/landscape image</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {messageType === 'custom' && (<div style={{ marginBottom: 16 }}><label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Message</label><textarea style={{ ...inputStyle, minHeight: 100, resize: 'vertical', fontFamily: 'inherit' }} placeholder="Type your message here..." value={customMessage} onChange={(e) => setCustomMessage(e.target.value)} /><p style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>Note: Custom messages can only be sent to customers who messaged you in the last 24 hours. For customers outside the 24h window, use a Meta template instead.</p></div>)}
          <div style={{ marginBottom: 16 }}><label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Discount Code (optional \u2014 for order tracking)</label><input style={inputStyle} placeholder="e.g. SUM26" value={discountCode} onChange={(e) => setDiscountCode(e.target.value)} /><p style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>Orders using this code will be tracked as campaign conversions</p></div>
          <div style={{ marginBottom: 20 }}><label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: COLORS.text, marginBottom: 6 }}>Schedule (optional {'\u2014'} leave empty to send manually)</label><input type="datetime-local" style={inputStyle} value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} /></div>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}><button style={btnSecondary} onClick={closeCreate}>Cancel</button><button style={{ ...btnPrimary, opacity: creating ? 0.6 : 1 }} onClick={handleCreate} disabled={creating}>{creating ? 'Creating...' : 'Create Campaign'}</button></div>
        </div>
      )}

      {campaigns.length === 0 && !showCreate ? (
        <div style={{ textAlign: 'center', padding: 48, background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0' }}><p style={{ fontSize: 16, color: COLORS.muted, marginBottom: 16 }}>No campaigns yet. Create your first campaign to start messaging customers.</p><button style={btnPrimary} onClick={openCreate}>+ Create Campaign</button></div>
      ) : campaigns.length > 0 && (
        <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,.06)' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9' }}>
            <input style={{ ...inputStyle, margin: 0 }} placeholder="Search campaigns by name..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
          </div>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {campaigns.filter((c) => !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase())).map((c, i) => {
              const sc = STATUS_COLORS[c.status] || STATUS_COLORS.draft
              const progress = c.total_recipients > 0 ? Math.round((c.sent_count / c.total_recipients) * 100) : 0
              return (
                <div
                  key={c.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    padding: '12px 16px',
                    borderTop: i > 0 ? '1px solid #f1f5f9' : 'none',
                    cursor: 'pointer',
                    transition: 'background 0.15s',
                  }}
                  onClick={() => openDetail(c)}
                  onMouseEnter={(e) => { e.currentTarget.style.background = '#f8fafc' }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = '' }}
                >
                  {/* Status dot */}
                  <div style={{ width: 10, height: 10, borderRadius: '50%', background: sc.text, flexShrink: 0 }} />

                  {/* Name + type */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: COLORS.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</div>
                    <div style={{ fontSize: 12, color: COLORS.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.message_type === 'template' ? c.template_name : 'Custom'}</div>
                  </div>

                  {/* Mini progress bar */}
                  <div style={{ width: 60, flexShrink: 0 }}>
                    <div style={{ height: 4, borderRadius: 2, background: '#f1f5f9', overflow: 'hidden' }}>
                      <div style={{ height: '100%', borderRadius: 2, width: `${progress}%`, background: c.failed_count > 0 && c.sent_count === 0 ? '#dc2626' : '#059669' }} />
                    </div>
                    <div style={{ fontSize: 10, color: COLORS.muted, textAlign: 'center', marginTop: 2 }}>{c.sent_count}/{c.total_recipients}</div>
                  </div>

                  {/* Status badge */}
                  <span style={{ padding: '2px 8px', borderRadius: 12, fontSize: 11, fontWeight: 600, background: sc.bg, color: sc.text, whiteSpace: 'nowrap', flexShrink: 0 }}>{c.status}</span>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                    {(c.status === 'draft' || c.status === 'scheduled') && (
                      <button style={{ ...btnPrimary, fontSize: 13, padding: '6px 18px', minWidth: 70, opacity: (sending && sendingId === c.id) ? 0.6 : 1 }} disabled={sending && sendingId === c.id} onClick={() => handleSend(c.id)}>{sending && sendingId === c.id ? '...' : 'Send'}</button>
                    )}
                    {c.status === 'sending' && (
                      <button style={{ ...btnDanger, fontSize: 13, padding: '6px 16px', minWidth: 65 }} onClick={() => handleStop(c.id)}>Stop</button>
                    )}
                    <button style={{ ...btnDanger, fontSize: 13, padding: '6px 16px', minWidth: 65, opacity: deletingId === c.id ? 0.6 : 1 }} disabled={deletingId === c.id} onClick={() => handleDelete(c.id)}>{deletingId === c.id ? '...' : 'Delete'}</button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {channels.length > 0 && (
        <div style={{ marginTop: 32, background: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,.06)' }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, color: COLORS.text, margin: '0 0 20px' }}>WhatsApp Profile Photos</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {channels.map((ch) => {
              const photo = channelPhotos[ch.id]; const isUploading = uploadingChannelId === ch.id
              return (
                <div key={ch.id} style={{ display: 'flex', gap: 16, alignItems: 'center', padding: 16, background: '#f8fafc', borderRadius: 10, border: '1px solid #e2e8f0' }}>
                  <div style={{ width: 64, height: 64, borderRadius: '50%', overflow: 'hidden', background: '#e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #cbd5e1', flexShrink: 0 }}>
                    {photo ? (<img src={photo} alt={ch.display_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />) : (<span style={{ fontSize: 24, color: COLORS.muted }}>{String.fromCodePoint(0x1F4F7)}</span>)}
                  </div>
                  <div style={{ flex: 1 }}><p style={{ fontSize: 14, fontWeight: 600, color: COLORS.text, margin: '0 0 2px' }}>{ch.display_name}{ch.is_default ? ' (Default)' : ''}</p><p style={{ fontSize: 13, color: COLORS.muted, margin: 0 }}>{ch.phone_number || ch.phone_number_id}</p></div>
                  <div><input id={`photo-${ch.id}`} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleChannelPhotoUpload(ch.id, f); e.target.value = '' }} /><button style={{ ...btnPrimary, fontSize: 13, padding: '6px 16px', opacity: isUploading ? 0.6 : 1 }} disabled={isUploading} onClick={() => document.getElementById(`photo-${ch.id}`)?.click()}>{isUploading ? 'Uploading...' : photo ? 'Change' : 'Upload'}</button></div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
