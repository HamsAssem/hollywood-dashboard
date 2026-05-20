'use client'

import { useEffect, useMemo, useState } from 'react'
import { COLORS } from '@/lib/constants'

interface TemplateComponent {
  type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS'
  format?: string
  text?: string
  example?: { body_text?: string[][]; header_text?: string[] }
  buttons?: Array<{ type: string; text: string; url?: string }>
}

interface WABATemplate {
  name: string
  language: string
  status: string
  category: string
  components: TemplateComponent[]
}

type Props = {
  open: boolean
  onClose: () => void
  onCreated: (conversationId: string) => void
  channelId?: string
}

// Parses a template body like "Hello {{1}}, your order {{2}} is {{3}}"
// into a sorted list of variable indexes so we can render an input per var.
function extractBodyVars(template: WABATemplate): { text: string; count: number } {
  const body = template.components.find((c) => c.type === 'BODY')
  const text = body?.text ?? ''
  const matches = text.match(/\{\{(\d+)\}\}/g) ?? []
  const count = new Set(matches).size
  return { text, count }
}

export default function StartConversationModal({ open, onClose, onCreated, channelId }: Props) {
  const [templates, setTemplates] = useState<WABATemplate[]>([])
  const [loading, setLoading] = useState(false)
  const [templateName, setTemplateName] = useState<string>('')
  const [language, setLanguage] = useState<string>('en')
  const [phone, setPhone] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [params, setParams] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setLoading(true)
    const url = channelId
      ? `/api/whatsapp/templates?channel_id=${channelId}`
      : '/api/whatsapp/templates'
    fetch(url)
      .then((r) => r.json())
      .then((json) => {
        if (json.success) {
          setTemplates(json.data)
          if (json.data.length > 0) {
            setTemplateName(json.data[0].name)
            setLanguage(json.data[0].language)
          }
        } else {
          setError(json.error ?? 'failed to load templates')
        }
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false))
  }, [open, channelId])

  const selected = useMemo(
    () => templates.find((t) => t.name === templateName && t.language === language),
    [templates, templateName, language],
  )
  const vars = useMemo(
    () => (selected ? extractBodyVars(selected) : { text: '', count: 0 }),
    [selected],
  )

  useEffect(() => {
    setParams(new Array(vars.count).fill(''))
  }, [vars.count])

  const preview = useMemo(() => {
    let t = vars.text
    params.forEach((v, i) => {
      t = t.replaceAll(`{{${i + 1}}}`, v || `{{${i + 1}}}`)
    })
    return t
  }, [vars.text, params])

  if (!open) return null

  const handleSend = async () => {
    if (!phone.trim() || !templateName) return
    setBusy(true)
    setError(null)
    try {
      const components =
        params.length > 0
          ? [
              {
                type: 'body' as const,
                parameters: params.map((p) => ({ type: 'text' as const, text: p })),
              },
            ]
          : []
      const res = await fetch('/api/whatsapp/template', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          to: phone,
          name: customerName || null,
          template: templateName,
          language,
          components,
          summary: preview,
          channel_id: channelId || undefined,
        }),
      })
      const json = await res.json()
      if (!json.success) {
        setError(json.error ?? 'send failed')
      } else {
        onCreated(json.conversation_id)
        onClose()
        setPhone('')
        setCustomerName('')
        setParams([])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const languageOptions = Array.from(
    new Set(templates.filter((t) => t.name === templateName).map((t) => t.language)),
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(15, 23, 42, 0.5)' }}
      onClick={onClose}
    >
      <div
        className="rounded-xl w-[560px] max-w-[90vw] max-h-[85vh] overflow-y-auto"
        style={{ background: COLORS.card, border: `1px solid ${COLORS.border}` }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-4 border-b flex items-center justify-between"
          style={{ borderColor: COLORS.border }}
        >
          <h2 className="text-[15px] font-semibold" style={{ color: COLORS.text }}>
            Start conversation
          </h2>
          <button
            onClick={onClose}
            className="text-[14px] cursor-pointer"
            style={{ color: COLORS.muted }}
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[12px]" style={{ color: COLORS.muted }}>
            Send an approved WhatsApp template to any number — no prior message from
            the customer required. Meta only allows initiating conversations via
            templates.
          </p>

          <div>
            <Label>Customer phone (with country code)</Label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+201012345678"
              dir="ltr"
              className="w-full text-[13px] px-3 py-2 rounded-md outline-none"
              style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
            />
          </div>

          <div>
            <Label>Customer name (optional)</Label>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Nour Ali"
              className="w-full text-[13px] px-3 py-2 rounded-md outline-none"
              style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Template</Label>
              <select
                value={templateName}
                onChange={(e) => {
                  setTemplateName(e.target.value)
                  const first = templates.find((t) => t.name === e.target.value)
                  if (first) setLanguage(first.language)
                }}
                className="w-full text-[13px] px-3 py-2 rounded-md outline-none"
                style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
              >
                {loading && <option>Loading…</option>}
                {!loading && templates.length === 0 && <option>No approved templates</option>}
                {Array.from(new Set(templates.map((t) => t.name))).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Language</Label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full text-[13px] px-3 py-2 rounded-md outline-none"
                style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
              >
                {languageOptions.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {vars.count > 0 && (
            <div className="space-y-2">
              <Label>Template variables</Label>
              {params.map((v, i) => (
                <input
                  key={i}
                  value={v}
                  onChange={(e) => {
                    const copy = [...params]
                    copy[i] = e.target.value
                    setParams(copy)
                  }}
                  placeholder={`{{${i + 1}}}`}
                  className="w-full text-[13px] px-3 py-2 rounded-md outline-none"
                  style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
                  dir="auto"
                />
              ))}
            </div>
          )}

          <div>
            <Label>Preview</Label>
            <div
              className="text-[13px] p-3 rounded-md whitespace-pre-wrap"
              style={{ background: '#eef2ff', color: COLORS.text }}
              dir="auto"
            >
              {preview || 'Pick a template…'}
            </div>
          </div>

          {error && (
            <div
              className="text-[12px] p-2 rounded-md"
              style={{ background: '#fee2e2', color: '#991b1b' }}
            >
              {error}
            </div>
          )}
        </div>

        <div
          className="px-5 py-3 border-t flex justify-end gap-2"
          style={{ borderColor: COLORS.border }}
        >
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-[12px] rounded-lg cursor-pointer"
            style={{ background: '#f1f5f9', color: COLORS.text }}
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={busy || !phone.trim() || !templateName}
            className="px-3 py-1.5 text-[12px] font-medium rounded-lg text-white cursor-pointer disabled:opacity-50"
            style={{ background: '#6366f1' }}
          >
            {busy ? 'Sending…' : 'Send & open thread'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label
      className="block text-[11px] font-semibold uppercase tracking-wider mb-1"
      style={{ color: COLORS.muted }}
    >
      {children}
    </label>
  )
}
