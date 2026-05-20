'use client'

import { useState } from 'react'
import { COLORS, PRIORITY_CONFIG } from '@/lib/constants'
import type { InboxConversation, Priority } from '@/lib/chat/inbox-types'

const SUGGESTED_TAGS = ['vip', 'repeat', 'new', 'complainer', 'wholesale', 'influencer', 'follow-up', 'urgent']

type Props = {
  conversation: InboxConversation
  onAddTag?: (tag: string) => Promise<boolean> | void
  onRemoveTag?: (tag: string) => Promise<boolean> | void
  onSaveNote?: (note: string) => Promise<boolean> | void
  onSetPriority?: (priority: Priority) => Promise<boolean> | void
}

export default function CustomerPanel({ conversation, onAddTag, onRemoveTag, onSaveNote, onSetPriority }: Props) {
  const [tagInput, setTagInput] = useState('')
  const [noteInput, setNoteInput] = useState('')
  const [savingTag, setSavingTag] = useState(false)
  const [removingTag, setRemovingTag] = useState<string | null>(null)
  const [savingNote, setSavingNote] = useState(false)

  const displayName = conversation.customerName || conversation.customerPhone || 'Unknown'

  const handleAddTag = async () => {
    const t = tagInput.trim().toLowerCase()
    if (!t || !onAddTag) return
    setSavingTag(true)
    try {
      await onAddTag(t)
      setTagInput('')
    } finally {
      setSavingTag(false)
    }
  }

  const handleRemoveTag = async (tag: string) => {
    if (!onRemoveTag) return
    setRemovingTag(tag)
    try {
      await onRemoveTag(tag)
    } finally {
      setRemovingTag(null)
    }
  }

  const handleSaveNote = async () => {
    const n = noteInput.trim()
    if (!n || !onSaveNote) return
    setSavingNote(true)
    try {
      await onSaveNote(n)
      setNoteInput('')
    } finally {
      setSavingNote(false)
    }
  }

  return (
    <div className="h-full border-l overflow-y-auto" style={{ borderColor: COLORS.border }}>
      {/* Profile header */}
      <div className="p-4 border-b" style={{ borderColor: COLORS.border }}>
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center text-lg font-bold mb-3"
          style={{ background: '#eef2ff', color: '#6366f1' }}
        >
          {displayName.charAt(0)}
        </div>
        <h3 className="font-semibold text-[14px]" style={{ color: COLORS.text }}>
          {displayName}
        </h3>
        <p className="text-[12px]" style={{ color: COLORS.muted }}>
          {conversation.customerPhone || conversation.igHandle || '\u2014'}
        </p>
        <div className="flex gap-1 mt-2 flex-wrap">
          {conversation.tags.map((tag) => {
            const bg =
              tag === 'vip' ? '#dbeafe'
              : tag === 'repeat' ? '#dcfce7'
              : tag === 'new' ? '#f0f9ff'
              : tag === 'complainer' ? '#fee2e2'
              : tag === 'urgent' ? '#fef3c7'
              : tag === 'influencer' ? '#f5f3ff'
              : tag === 'wholesale' ? '#ecfdf5'
              : tag === 'follow-up' ? '#fff7ed'
              : '#f1f5f9'
            const fg =
              tag === 'vip' ? '#1e40af'
              : tag === 'repeat' ? '#166534'
              : tag === 'new' ? '#0369a1'
              : tag === 'complainer' ? '#991b1b'
              : tag === 'urgent' ? '#92400e'
              : tag === 'influencer' ? '#6d28d9'
              : tag === 'wholesale' ? '#065f46'
              : tag === 'follow-up' ? '#9a3412'
              : COLORS.muted
            return (
              <span
                key={tag}
                className="text-[10px] px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-1"
                style={{ background: bg, color: fg }}
              >
                {removingTag === tag ? '...' : tag}
                {onRemoveTag && (
                  <button
                    onClick={() => handleRemoveTag(tag)}
                    disabled={removingTag !== null}
                    className="cursor-pointer hover:opacity-70 disabled:opacity-40"
                    style={{ fontSize: '10px', lineHeight: 1 }}
                    title={`Remove "${tag}" tag`}
                  >
                    x
                  </button>
                )}
              </span>
            )
          })}
          {conversation.tags.length === 0 && (
            <span className="text-[10px] italic" style={{ color: COLORS.muted }}>
              No tags yet
            </span>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="p-4 border-b" style={{ borderColor: COLORS.border }}>
        <h4
          className="text-[11px] font-semibold uppercase tracking-wider mb-3"
          style={{ color: COLORS.muted }}
        >
          Customer Stats
        </h4>
        <div className="space-y-2.5">
          <Row label="Lifetime Orders" value={String(conversation.lifetimeOrders)} />
          <Row label="Lifetime Value" value={`${conversation.lifetimeValue.toLocaleString()} EGP`} />
          <Row
            label="Channel"
            value={
              conversation.channel === 'whatsapp'
                ? String.fromCodePoint(0x1F4F1) + ' WhatsApp'
                : conversation.channel === 'instagram'
                ? String.fromCodePoint(0x1F4F8) + ' Instagram'
                : conversation.channel
            }
          />
        </div>
      </div>

      {/* Current conversation info */}
      <div className="p-4 border-b" style={{ borderColor: COLORS.border }}>
        <h4
          className="text-[11px] font-semibold uppercase tracking-wider mb-3"
          style={{ color: COLORS.muted }}
        >
          This Conversation
        </h4>
        <div className="space-y-2.5">
          <Row
            label="Intent"
            value={
              <span
                className="text-[11px] px-2 py-0.5 rounded font-medium"
                style={{ background: '#f1f5f9', color: COLORS.text }}
              >
                {conversation.intent}
              </span>
            }
          />
          <Row
            label="Confidence"
            value={
              <span
                className="text-[11px] px-2 py-0.5 rounded font-medium"
                style={{
                  background:
                    conversation.confidence === 'high'
                      ? '#dcfce7'
                      : conversation.confidence === 'medium'
                      ? '#fef3c7'
                      : '#fee2e2',
                  color:
                    conversation.confidence === 'high'
                      ? '#166534'
                      : conversation.confidence === 'medium'
                      ? '#92400e'
                      : '#991b1b',
                }}
              >
                {conversation.confidence}
              </span>
            }
          />
          <Row
            label="Model"
            value={conversation.model.includes('opus') ? String.fromCodePoint(0x1F9E0) + ' Opus 4.6' : String.fromCodePoint(0x26A1) + ' Haiku 4.5'}
          />
          <Row label="Status" value={conversation.dbStatus} />
          {conversation.assignedStaffName && (
            <Row label="Assigned To" value={conversation.assignedStaffName} />
          )}
        </div>
      </div>

      {/* Priority */}
      <div className="p-4 border-b" style={{ borderColor: COLORS.border }}>
        <h4
          className="text-[11px] font-semibold uppercase tracking-wider mb-2"
          style={{ color: COLORS.muted }}
        >
          Priority
        </h4>
        <div className="flex gap-1 flex-wrap">
          {(Object.keys(PRIORITY_CONFIG) as Priority[]).map((p) => {
            const cfg = PRIORITY_CONFIG[p]
            const isActive = conversation.priority === p
            return (
              <button
                key={p}
                onClick={() => onSetPriority?.(p)}
                disabled={!onSetPriority}
                className="text-[10px] px-2 py-1 rounded-full font-semibold cursor-pointer transition-all disabled:cursor-default"
                style={{
                  background: isActive ? cfg.color : cfg.bg,
                  color: isActive ? '#fff' : cfg.color,
                  border: `1.5px solid ${cfg.color}`,
                  opacity: !onSetPriority ? 0.6 : 1,
                }}
              >
                {cfg.icon} {cfg.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Quick actions */}
      <div className="p-4 space-y-4">
        <div>
          <h4
            className="text-[11px] font-semibold uppercase tracking-wider mb-2"
            style={{ color: COLORS.muted }}
          >
            Add Tag
          </h4>
          <div className="flex gap-1">
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAddTag() }}
              placeholder="vip, repeat..."
              className="flex-1 text-[12px] px-2 py-1.5 rounded-md outline-none"
              style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
            />
            <button
              onClick={handleAddTag}
              disabled={savingTag || !tagInput.trim()}
              className="px-2 py-1.5 text-[12px] rounded-md text-white cursor-pointer disabled:opacity-50"
              style={{ background: '#6366f1' }}
            >
              {savingTag ? '...' : '+'}
            </button>
          </div>
          {/* Suggested tags */}
          {(() => {
            const available = SUGGESTED_TAGS.filter((t) => !conversation.tags.includes(t))
            if (available.length === 0) return null
            return (
              <div className="flex gap-1 flex-wrap mt-2">
                {available.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => {
                      if (onAddTag) {
                        setSavingTag(true)
                        Promise.resolve(onAddTag(tag)).finally(() => setSavingTag(false))
                      }
                    }}
                    disabled={savingTag}
                    className="text-[10px] px-2 py-0.5 rounded-full cursor-pointer hover:opacity-80 disabled:opacity-40 transition-opacity"
                    style={{ background: '#f1f5f9', color: COLORS.muted, border: `1px dashed ${COLORS.border}` }}
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            )
          })()}
        </div>

        <div>
          <h4
            className="text-[11px] font-semibold uppercase tracking-wider mb-2"
            style={{ color: COLORS.muted }}
          >
            Staff Note
          </h4>
          <textarea
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            rows={3}
            placeholder="Internal note about this customer..."
            className="w-full text-[12px] px-2 py-1.5 rounded-md outline-none resize-none"
            style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
          />
          <button
            onClick={handleSaveNote}
            disabled={savingNote || !noteInput.trim()}
            className="mt-1 w-full text-[12px] py-1.5 rounded-md cursor-pointer disabled:opacity-50"
            style={{ background: '#f1f5f9', color: COLORS.text }}
          >
            {savingNote ? 'Saving...' : (String.fromCodePoint(0x1F4BE) + ' Save note')}
          </button>
        </div>
      </div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-center gap-2">
      <span className="text-[12px]" style={{ color: COLORS.muted }}>
        {label}
      </span>
      <span className="text-[12px] font-semibold" style={{ color: COLORS.text }}>
        {value}
      </span>
    </div>
  )
}
