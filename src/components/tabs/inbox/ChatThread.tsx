'use client'

import { useEffect, useRef, useState } from 'react'
import { COLORS } from '@/lib/constants'
import type { InboxMessage, InboxConversation, MediaType } from '@/lib/chat/inbox-types'

type Props = {
  conversation: InboxConversation
  messages: InboxMessage[]
  onApprove: (messageId: string, editedContent?: string) => Promise<boolean> | void
  onTakeOver: (reason?: string) => Promise<boolean> | void
  onSend: (content: string) => Promise<boolean> | void
  onSendMedia?: (file: File, caption?: string) => Promise<boolean> | void
  onToggleBot?: (paused: boolean) => Promise<boolean> | void
  onDeleteMessage?: (messageId: string, mode: 'for_me' | 'for_all') => Promise<boolean> | void
  hasMoreMessages?: boolean
  loadingMoreMessages?: boolean
  onLoadMoreMessages?: () => void
}

function MediaPreview({
  mediaId,
  mediaType,
  conversationId,
}: {
  mediaId: string
  mediaType?: MediaType
  conversationId: string
}) {
  const proxyUrl = `/api/inbox/media?id=${encodeURIComponent(mediaId)}&conversation_id=${encodeURIComponent(conversationId)}`

  if (mediaType === 'image') {
    return (
      <div className="mt-2">
        <a href={proxyUrl} target="_blank" rel="noreferrer">
          <img
            src={proxyUrl}
            alt="Shared image"
            className="rounded-lg max-w-[280px] max-h-[300px] object-cover cursor-pointer"
            loading="lazy"
            style={{ border: '1px solid #e2e8f0' }}
          />
        </a>
      </div>
    )
  }

  if (mediaType === 'audio') {
    return (
      <div className="mt-2">
        <audio controls preload="none" className="max-w-[260px]" style={{ height: '36px' }}>
          <source src={proxyUrl} />
          Your browser does not support audio playback.
        </audio>
      </div>
    )
  }

  if (mediaType === 'video') {
    return (
      <div className="mt-2">
        <video
          controls
          preload="none"
          className="rounded-lg max-w-[280px] max-h-[300px]"
          style={{ border: '1px solid #e2e8f0' }}
        >
          <source src={proxyUrl} />
          Your browser does not support video playback.
        </video>
      </div>
    )
  }

  // document or unknown download link
  return (
    <div className="mt-2">
      <a
        href={proxyUrl}
        target="_blank"
        rel="noreferrer"
        className="text-[11px] underline inline-flex items-center gap-1"
        style={{ color: '#4338ca' }}
      >
        View attachment
      </a>
    </div>
  )
}

function MessageBubble({
  msg,
  editing,
  editedContent,
  onStartEdit,
  onChangeEdit,
  onCancelEdit,
  onReply,
  onDelete,
}: {
  msg: InboxMessage
  editing: boolean
  editedContent: string
  onStartEdit: () => void
  onChangeEdit: (v: string) => void
  onCancelEdit: () => void
  onReply?: () => void
  onDelete?: (mode: 'for_me' | 'for_all') => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const isCustomer = msg.role === 'customer'
  const isAgent = msg.role === 'agent'
  const isSystem = msg.role === 'system'

  if (isSystem) {
    return (
      <div className="flex justify-center my-3">
        <span
          className="text-[11px] px-3 py-1 rounded-full"
          style={{ background: '#f1f5f9', color: COLORS.muted }}
        >
          {msg.content}
        </span>
      </div>
    )
  }

  return (
    <div className={`flex ${isCustomer ? 'justify-start' : 'justify-end'} mb-3`}>
      <div
        className="max-w-[75%] rounded-2xl px-4 py-2.5 relative"
        style={{
          background: isCustomer ? '#ffffff' : isAgent ? '#dcfce7' : '#d1fae5',
          border: isCustomer ? '1px solid #e2e8f0' : 'none',
          borderBottomLeftRadius: isCustomer ? '4px' : '16px',
          borderBottomRightRadius: isCustomer ? '16px' : '4px',
        }}
      >
        {/* Staff / agent name label */}
        {(msg.role === 'staff' || msg.role === 'agent') && msg.staffName && (
          <div
            className="text-[10px] font-semibold mb-1"
            style={{ color: msg.role === 'staff' ? '#4338ca' : '#6366f1' }}
          >
            {msg.staffName}{msg.role === 'agent' ? ' (AI)' : ''}
          </div>
        )}

        {msg.requiresReview && (
          <div
            className="text-[10px] font-medium px-2 py-0.5 rounded-full mb-1.5 inline-block"
            style={{ background: '#fef3c7', color: '#92400e' }}
          >
            Draft — awaiting review
          </div>
        )}

        {editing ? (
          <textarea
            value={editedContent}
            onChange={(e) => onChangeEdit(e.target.value)}
            rows={4}
            autoFocus
            className="w-[60vw] max-w-[520px] text-[13px] p-2 rounded-md outline-none"
            style={{ background: '#fff', border: `1px solid ${COLORS.border}` }}
            dir="auto"
          />
        ) : (
          <p
            className="text-[13px] leading-relaxed whitespace-pre-wrap"
            style={{ color: COLORS.text }}
            dir="auto"
          >
            {msg.content}
          </p>
        )}

        {msg.mediaUrl && (
          <MediaPreview
            mediaId={msg.mediaUrl}
            mediaType={msg.mediaType}
            conversationId={msg.conversationId}
          />
        )}

        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          <span className="text-[10px]" style={{ color: COLORS.muted }}>
            {msg.timestamp}
          </span>
          {msg.model && (
            <span className="text-[10px]" style={{ color: COLORS.muted }}>
              • {msg.model.includes('opus') ? 'Opus' : 'Haiku'}
            </span>
          )}
          {msg.wasSent && <DeliveryTicks status={msg.deliveryStatus} />}
          {msg.confidence && (
            <span
              className="text-[10px] px-1 py-0.5 rounded"
              style={{
                background:
                  msg.confidence === 'high'
                    ? '#dcfce7'
                    : msg.confidence === 'medium'
                    ? '#fef3c7'
                    : '#fee2e2',
                color:
                  msg.confidence === 'high'
                    ? '#166534'
                    : msg.confidence === 'medium'
                    ? '#92400e'
                    : '#991b1b',
              }}
            >
              {msg.confidence}
            </span>
          )}
          {msg.requiresReview && !editing && (
            <button
              onClick={onStartEdit}
              className="text-[10px] underline cursor-pointer"
              style={{ color: '#4338ca' }}
            >
              edit draft
            </button>
          )}
          {editing && (
            <>
              <button
                onClick={onCancelEdit}
                className="text-[10px] underline cursor-pointer"
                style={{ color: '#6b7280' }}
              >
                cancel
              </button>
            </>
          )}
          {onReply && !editing && (
            <button
              onClick={onReply}
              className="text-[10px] underline cursor-pointer"
              style={{ color: '#6366f1' }}
            >
              reply
            </button>
          )}
          {onDelete && !editing && !msg.requiresReview && (
            <div className="relative">
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className="text-[10px] cursor-pointer px-1"
                style={{ color: COLORS.muted }}
              >
                &#x22EE;
              </button>
              {menuOpen && (
                <div
                  className="absolute z-50 rounded-lg shadow-lg py-1 min-w-[140px]"
                  style={{
                    background: '#fff',
                    border: '1px solid ' + COLORS.border,
                    bottom: '100%',
                    right: isCustomer ? 'auto' : 0,
                    left: isCustomer ? 0 : 'auto',
                    marginBottom: 4,
                  }}
                >
                  {onDelete && (
                    <>
                      <button
                        onClick={() => { setMenuOpen(false); onDelete('for_me') }}
                        className="w-full text-left px-3 py-1.5 text-[12px] cursor-pointer hover:bg-gray-50"
                        style={{ color: COLORS.text }}
                      >
                        Delete for me
                      </button>
                      <button
                        onClick={() => { setMenuOpen(false); onDelete('for_all') }}
                        className="w-full text-left px-3 py-1.5 text-[12px] cursor-pointer hover:bg-red-50"
                        style={{ color: '#dc2626' }}
                      >
                        Delete for all
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        {msg.toolsUsed && msg.toolsUsed.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {msg.toolsUsed.map((tool, i) => (
              <span
                key={i}
                className="text-[10px] px-1.5 py-0.5 rounded font-mono"
                style={{ background: '#f8fafc', color: COLORS.muted, border: `1px solid ${COLORS.border}` }}
              >
                {tool}
              </span>
            ))}
          </div>
        )}
        {msg.reviewReason && (
          <p className="text-[10px] mt-1.5 italic" style={{ color: '#b45309' }}>
            Reason: {msg.reviewReason}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * WhatsApp-style delivery ticks for outbound messages.
 *  sent      → single grey check
 *  delivered → double grey check
 *  read      → double blue check
 *  failed    → red mark
 *  (no status yet) → single grey check, treated as "sent"
 */
function DeliveryTicks({ status }: { status?: 'sent' | 'delivered' | 'read' | 'failed' }) {
  if (status === 'failed') {
    return <span className="text-[11px]" style={{ color: '#dc2626' }} title="Failed to send">{'\u2717'}</span>
  }
  const isRead = status === 'read'
  const isDelivered = status === 'delivered' || isRead
  const color = isRead ? '#53bdeb' : '#94a3b8'
  const label = isRead ? 'Read' : isDelivered ? 'Delivered' : 'Sent'
  return (
    <span className="text-[11px] leading-none" style={{ color }} title={label}>
      {isDelivered ? '\u2713\u2713' : '\u2713'}
    </span>
  )
}

export default function ChatThread({ conversation, messages, onApprove, onTakeOver, onSend, onSendMedia, onToggleBot, onDeleteMessage, hasMoreMessages, loadingMoreMessages, onLoadMoreMessages }: Props) {
  const draft = messages.find((m) => m.requiresReview)
  const hasDraft = Boolean(draft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editedContent, setEditedContent] = useState('')
  const [composer, setComposer] = useState('')
  const [busy, setBusy] = useState<'approve' | 'takeover' | 'send' | 'delete' | null>(null)
  const [replyTo, setReplyTo] = useState<InboxMessage | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, conversation.id])

  const startEdit = (m: InboxMessage) => {
    setEditingId(m.id)
    setEditedContent(m.content)
  }
  const cancelEdit = () => {
    setEditingId(null)
    setEditedContent('')
  }

  const handleApprove = async () => {
    if (!draft) return
    setBusy('approve')
    try {
      const edited = editingId === draft.id ? editedContent : undefined
      await onApprove(draft.id, edited)
      cancelEdit()
    } finally {
      setBusy(null)
    }
  }

  const handleTakeOver = async () => {
    setBusy('takeover')
    try {
      await onTakeOver('Staff takeover from dashboard')
    } finally {
      setBusy(null)
    }
  }

  const handleSend = async () => {
    const text = composer.trim()
    if (!text) return
    setBusy('send')
    try {
      // If replying, prepend quoted text
      let fullText = text
      if (replyTo) {
        const quotedName = replyTo.role === 'customer' ? (conversation.customerName || 'Customer') : (replyTo.staffName || 'Staff')
        const quotedPreview = (replyTo.content || '').slice(0, 120) + ((replyTo.content || '').length > 120 ? '...' : '')
        fullText = `> *${quotedName}:* ${quotedPreview}

${text}`
      }
      const ok = await onSend(fullText)
      if (ok) {
        setComposer('')
        setReplyTo(null)
      }
    } finally {
      setBusy(null)
    }
  }

  const handleReply = (msg: InboxMessage) => {
    setReplyTo(msg)
    composerRef.current?.focus()
  }

  const imageInputRef = useRef<HTMLInputElement>(null)
  const videoInputRef = useRef<HTMLInputElement>(null)

  // Voice recording state
  const [recording, setRecording] = useState(false)
  const [recordingTime, setRecordingTime] = useState(0)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const cancelledRef = useRef(false)

  const cleanupRecording = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    mediaRecorderRef.current = null
    setRecordingTime(0)
    setRecording(false)
  }

  const startRecording = async () => {
    if (!onSendMedia) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      cancelledRef.current = false
      const mimeType = MediaRecorder.isTypeSupported('audio/ogg; codecs=opus')
        ? 'audio/ogg; codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm; codecs=opus')
        ? 'audio/webm; codecs=opus'
        : 'audio/webm'
      const recorder = new MediaRecorder(stream, { mimeType })
      chunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        cleanupRecording()
        if (cancelledRef.current || chunksRef.current.length === 0) return
        const blob = new Blob(chunksRef.current, { type: 'audio/ogg' })
        const file = new File([blob], 'voice-note.ogg', { type: 'audio/ogg' })
        setBusy('send')
        Promise.resolve(onSendMedia(file))
          .catch((err: unknown) => {
            console.error('Voice note send failed:', err)
            alert('Failed to send voice note. Please try again.')
          })
          .finally(() => setBusy(null))
      }
      mediaRecorderRef.current = recorder
      recorder.start(250)
      setRecording(true)
      setRecordingTime(0)
      timerRef.current = setInterval(() => setRecordingTime((t) => t + 1), 1000)
    } catch (err) {
      console.error('Mic access denied:', err)
      cleanupRecording()
      alert('Could not access microphone. Please allow mic access and try again.')
    }
  }

  const stopRecording = () => {
    cancelledRef.current = false
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
  }

  const cancelRecording = () => {
    cancelledRef.current = true
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    } else {
      cleanupRecording()
    }
  }

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !onSendMedia) return
    e.target.value = ''
    setBusy('send')
    try {
      const caption = (file.type.startsWith('image/') || file.type.startsWith('video/')) ? composer.trim() || undefined : undefined
      await onSendMedia(file, caption)
      if (caption) setComposer('')
    } finally {
      setBusy(null)
    }
  }

  const displayName = conversation.customerName || conversation.customerPhone || 'Unknown'

  // 24-hour WhatsApp session window check
  const isWhatsApp = conversation.channel === 'whatsapp'
  const sessionExpired = (() => {
    if (!isWhatsApp) return false
    if (!conversation.lastCustomerAtIso) return false // customer never messaged — template window still open
    const lastCustomer = new Date(conversation.lastCustomerAtIso).getTime()
    const now = Date.now()
    const hours24 = 24 * 60 * 60 * 1000
    return now - lastCustomer > hours24
  })()

  // Build wa.me link for direct WhatsApp chat
  const waLink = (() => {
    const phone = conversation.customerPhone
    if (!phone) return null
    const digits = phone.replace(/[^\d]/g, '')
    return `https://web.whatsapp.com/send?phone=${digits}`
  })()

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div
        className="p-4 border-b flex items-center justify-between"
        style={{ borderColor: COLORS.border }}
      >
        <div>
          <h3 className="font-semibold text-[14px]" style={{ color: COLORS.text }}>
            {displayName}
          </h3>
          <p className="text-[12px]" style={{ color: COLORS.muted }}>
            {conversation.channel === 'whatsapp'
              ? 'WhatsApp'
              : conversation.channel === 'instagram'
              ? 'Instagram'
              : conversation.channel}
            {conversation.customerPhone ? ` | ${conversation.customerPhone}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {conversation.tags.map((tag) => (
            <span
              key={tag}
              className="text-[11px] px-2 py-0.5 rounded-full font-medium"
              style={{
                background:
                  tag === 'vip'
                    ? '#dbeafe'
                    : tag === 'repeat'
                    ? '#f0fdf4'
                    : tag === 'complainer'
                    ? '#fee2e2'
                    : '#f1f5f9',
                color:
                  tag === 'vip'
                    ? '#1e40af'
                    : tag === 'repeat'
                    ? '#166534'
                    : tag === 'complainer'
                    ? '#991b1b'
                    : COLORS.muted,
              }}
            >
              {tag}
            </span>
          ))}
          {onToggleBot && (
            <button
              onClick={() => onToggleBot(!conversation.botPaused)}
              className="text-[11px] px-3 py-1 rounded-full font-medium cursor-pointer transition-colors"
              style={{
                background: conversation.botPaused ? '#fee2e2' : '#dcfce7',
                color: conversation.botPaused ? '#991b1b' : '#166534',
              }}
            >
              {conversation.botPaused ? 'Bot Paused' : 'Bot Active'}
            </button>
          )}
        </div>
      </div>

      {/* 24h session expired warning */}
      {sessionExpired && (
        <div
          className="px-4 py-2.5 flex items-center gap-2"
          style={{ background: '#fef2f2', borderBottom: '1px solid #fecaca' }}
        >
          <span className="text-[16px]">⚠️</span>
          <div className="flex-1">
            <p className="text-[12px] font-semibold" style={{ color: '#dc2626' }}>
              WhatsApp 24-hour session expired
            </p>
            <p className="text-[11px]" style={{ color: '#991b1b' }}>
              The customer hasn&apos;t messaged in the last 24 hours. Continue the conversation on WhatsApp directly.
            </p>
          </div>
          {waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 px-3 py-1.5 text-[12px] font-semibold rounded-lg text-white no-underline hover:opacity-90 transition-opacity"
              style={{ background: '#25D366' }}
            >
              Open in WhatsApp
            </a>
          )}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4" style={{ background: '#fafbfc' }}>
        {hasMoreMessages && (
          <div className="text-center mb-3">
            <button
              onClick={onLoadMoreMessages}
              disabled={loadingMoreMessages}
              className="px-4 py-1.5 text-[12px] font-medium rounded-lg cursor-pointer transition-colors"
              style={{
                background: '#f1f5f9',
                color: '#475569',
                border: '1px solid #e2e8f0',
                opacity: loadingMoreMessages ? 0.6 : 1,
              }}
            >
              {loadingMoreMessages ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        )}
        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            msg={msg}
            editing={editingId === msg.id}
            editedContent={editedContent}
            onStartEdit={() => startEdit(msg)}
            onChangeEdit={setEditedContent}
            onCancelEdit={cancelEdit}
            onReply={!sessionExpired && msg.role !== 'system' ? () => handleReply(msg) : undefined}
            onDelete={onDeleteMessage ? async (mode) => {
              if (!confirm(mode === 'for_all' ? 'Delete this message permanently? (The customer may still see it on WhatsApp)' : 'Hide this message from the dashboard?')) return
              setBusy('delete')
              try { await onDeleteMessage(msg.id, mode) } finally { setBusy(null) }
            } : undefined}
          />
        ))}
        <div ref={endRef} />
      </div>

      {/* Review actions bar */}
      {hasDraft && (
        <div
          className="p-3 border-t flex items-center justify-between"
          style={{ borderColor: COLORS.border, background: '#fffbeb' }}
        >
          <p className="text-[12px] font-medium" style={{ color: '#92400e' }}>
            Agent drafted a reply — review before sending
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleApprove}
              disabled={busy !== null}
              className="px-3 py-1.5 text-[12px] font-medium rounded-lg text-white cursor-pointer transition-colors hover:opacity-90 disabled:opacity-50"
              style={{ background: '#059669' }}
            >
              {busy === 'approve' ? 'Sending...' : editingId ? 'Save & Send' : 'Approve & Send'}
            </button>
            <button
              onClick={handleTakeOver}
              disabled={busy !== null}
              className="px-3 py-1.5 text-[12px] font-medium rounded-lg cursor-pointer transition-colors hover:opacity-90 disabled:opacity-50"
              style={{ background: '#fee2e2', color: '#991b1b' }}
            >
              {busy === 'takeover' ? '...' : 'Take Over'}
            </button>
          </div>
        </div>
      )}

      {/* Reply preview */}
      {replyTo && !sessionExpired && (
        <div
          className="px-4 py-2 border-t flex items-center gap-2"
          style={{ borderColor: COLORS.border, background: '#f0f0ff', borderLeft: '3px solid #6366f1' }}
        >
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-semibold" style={{ color: '#6366f1' }}>
              {replyTo.role === 'customer' ? (conversation.customerName || 'Customer') : (replyTo.staffName || 'Staff')}
            </p>
            <p className="text-[12px] truncate" style={{ color: COLORS.muted }}>
              {replyTo.content?.slice(0, 100) || '(media)'}
            </p>
          </div>
          <button
            onClick={() => setReplyTo(null)}
            className="text-[14px] cursor-pointer shrink-0 px-1"
            style={{ color: COLORS.muted }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Staff composer */}
      <div
        className="p-3 border-t flex items-end gap-2"
        style={{ borderColor: COLORS.border, background: sessionExpired ? '#fef2f2' : COLORS.card }}
      >
        {sessionExpired ? (
          <div className="flex-1 flex items-center justify-center gap-3 py-1">
            <p className="text-[12px] font-medium" style={{ color: '#dc2626' }}>
              24h session expired
            </p>
            {waLink && (
              <a
                href={waLink}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 px-3 py-1.5 text-[12px] font-semibold rounded-lg text-white no-underline hover:opacity-90 transition-opacity"
                style={{ background: '#25D366' }}
              >
                Continue on WhatsApp
              </a>
            )}
          </div>
        ) : recording ? (
          /* Recording bar */
          <div className="flex-1 flex items-center gap-3">
            <div
              className="flex items-center gap-2 flex-1 px-3 py-2 rounded-lg"
              style={{ background: '#fef2f2', border: '1px solid #fecaca' }}
            >
              <span
                className="inline-block w-2.5 h-2.5 rounded-full"
                style={{ background: '#ef4444', animation: 'pulse 1s infinite' }}
              />
              <span className="text-[13px] font-medium" style={{ color: '#dc2626' }}>
                Recording... {Math.floor(recordingTime / 60)}:{String(recordingTime % 60).padStart(2, '0')}
              </span>
            </div>
            <button
              onClick={cancelRecording}
              title="Cancel"
              className="px-3 py-2 text-[12px] font-medium rounded-lg cursor-pointer"
              style={{ background: '#fee2e2', color: '#991b1b' }}
            >
              Cancel
            </button>
            <button
              onClick={stopRecording}
              title="Send voice note"
              className="px-3 py-2 text-[12px] font-medium rounded-lg text-white cursor-pointer"
              style={{ background: '#059669' }}
            >
              Send
            </button>
          </div>
        ) : (
          /* Normal composer */
          <>
            {onSendMedia && (
              <>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleMediaSelect}
                />
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={handleMediaSelect}
                />
                <button
                  onClick={() => imageInputRef.current?.click()}
                  disabled={busy !== null}
                  title="Send image"
                  className="px-2 py-2 text-[16px] rounded-lg cursor-pointer disabled:opacity-50 hover:bg-gray-100"
                >
                  📷
                </button>
                <button
                  onClick={() => videoInputRef.current?.click()}
                  disabled={busy !== null}
                  title="Send video"
                  className="px-2 py-2 text-[16px] rounded-lg cursor-pointer disabled:opacity-50 hover:bg-gray-100"
                >
                  🎥
                </button>
                <button
                  onClick={startRecording}
                  disabled={busy !== null}
                  title="Record voice note"
                  className="px-2 py-2 text-[16px] rounded-lg cursor-pointer disabled:opacity-50 hover:bg-gray-100"
                >
                  🎤
                </button>
              </>
            )}
            <textarea
              ref={composerRef}
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
              rows={2}
              placeholder="Type a reply... (Enter to send, Shift+Enter for new line)"
              dir="auto"
              className="flex-1 text-[13px] px-3 py-2 rounded-lg resize-none outline-none"
              style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
            />
            <button
              onClick={handleSend}
              disabled={!composer.trim() || busy !== null}
              className="px-3 py-2 text-[12px] font-medium rounded-lg text-white cursor-pointer disabled:opacity-50"
              style={{ background: '#6366f1' }}
            >
              {busy === 'send' ? '...' : 'Send'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
