'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { COLORS, STAFF_MEMBERS } from '@/lib/constants'
import type { InboxConversation } from '@/lib/chat/inbox-types'
import ConversationList from './inbox/ConversationList'
import ChatThread from './inbox/ChatThread'
import CustomerPanel from './inbox/CustomerPanel'
import StartConversationModal from './inbox/StartConversationModal'
import StaffPerformance from './inbox/StaffPerformance'
import BackupPanel from './inbox/BackupPanel'
import { MOCK_CONVERSATIONS, MOCK_MESSAGES } from './inbox/mock-data'
import { useInboxLive } from '@/hooks/useInboxLive'

function useIsMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${breakpoint}px)`)
    setIsMobile(mql.matches)
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    mql.addEventListener('change', handler)
    return () => mql.removeEventListener('change', handler)
  }, [breakpoint])
  return isMobile
}

export default function InboxTab() {
  const live = useInboxLive()
  const [filter, setFilter] = useState('all')
  const [mockSelectedId, setMockSelectedId] = useState<string | null>('1')
  const [startOpen, setStartOpen] = useState(false)
  const [perfOpen, setPerfOpen] = useState(false)
  const [backupsOpen, setBackupsOpen] = useState(false)
  const [mobileView, setMobileView] = useState<'list' | 'chat' | 'customer'>('list')
  const isMobile = useIsMobile()

  const conversations = (live.usingMock ? MOCK_CONVERSATIONS : live.conversations) ?? []
  const selectedId = live.usingMock ? mockSelectedId : live.selectedId
  const setSelectedId = live.usingMock ? setMockSelectedId : live.setSelectedId
  const selectedConvBase = conversations.find((c) => c.id === selectedId) ?? null
  const messages = live.usingMock
    ? (selectedId ? MOCK_MESSAGES[selectedId] ?? [] : [])
    : live.messages ?? []

  useEffect(() => {
    // Don't auto-select when user has an active search — their selection may be a search result
    // not yet in the main conversations array
    if (live.searchHitIds) return
    if (!selectedId || !conversations.find((c) => c.id === selectedId)) {
      const first = conversations[0]?.id ?? null
      if (first) setSelectedId(first)
    }
  }, [selectedId, conversations, setSelectedId, live.searchHitIds])

  const reviewCount = useMemo(
    () =>
      live.stats?.pendingReview ??
      conversations.filter((c) => c.status === 'needs_review').length,
    [conversations, live.stats],
  )
  const escalatedCount = useMemo(
    () =>
      live.stats?.escalated ??
      conversations.filter((c) => c.status === 'escalated').length,
    [conversations, live.stats],
  )

  const statsSummary = live.stats
    ? '📊 Today: ' + live.stats.handledToday + ' handled • ' + live.stats.autoSentPct + '% auto-sent • $' + live.stats.costUsdToday.toFixed(2) + ' cost • ' + live.stats.editedDraftsToday + ' drafts edited'
    : '📊 Today: 487 messages handled • 94% auto-sent • $1.23 cost'

  // When ConversationList search finds results, store them so clicking opens the right chat
  const [searchConvs, setSearchConvs] = useState<InboxConversation[]>([])
  const handleSearchResults = useCallback((convs: InboxConversation[]) => {
    setSearchConvs(convs)
  }, [])

  // Find selectedConv in search results too
  const selectedConv = selectedConvBase ?? searchConvs.find((c) => c.id === selectedId) ?? null

  const handleSelectConversation = (id: string) => {
    setSelectedId(id)
    if (isMobile) setMobileView('chat')
    // Mark as read — clears unread locally + persists to DB
    live.markRead(id)
  }

  const handleMobileBack = () => setMobileView('list')
  const handleMobileCustomer = () => setMobileView('customer')

  return (
    <div>
      {/* Toolbar - compact on mobile */}
      <div className="flex items-center gap-2 mb-3 flex-wrap" style={{ fontSize: isMobile ? 11 : 13 }}>
        <div
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg"
          style={{ background: reviewCount > 0 ? '#fef2f2' : '#f0fdf4' }}
        >
          <span style={{ fontSize: isMobile ? 11 : 13 }}>{reviewCount > 0 ? '🔴' : '🟢'}</span>
          <span
            className="font-semibold"
            style={{ color: reviewCount > 0 ? '#dc2626' : '#059669', fontSize: isMobile ? 11 : 13 }}
          >
            {reviewCount} review
          </span>
        </div>
        <div
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg"
          style={{ background: escalatedCount > 0 ? '#fffbeb' : '#f8fafc' }}
        >
          <span style={{ fontSize: isMobile ? 11 : 13 }}>{escalatedCount > 0 ? '🟡' : '⚪'}</span>
          <span
            className="font-medium"
            style={{ color: escalatedCount > 0 ? '#d97706' : COLORS.muted, fontSize: isMobile ? 11 : 13 }}
          >
            {escalatedCount} escalated
          </span>
        </div>

        {live.usingMock && (
          <div
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px]"
            style={{ background: '#fef3c7', color: '#92400e' }}
            title={live.error ?? ''}
          >
            ⚠ Mock data
          </div>
        )}
        {!live.usingMock && live.lastUpdated && !isMobile && (
          <div
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px]"
            style={{ background: '#f0fdf4', color: '#166534' }}
          >
            🟢 Live • {new Date(live.lastUpdated).toLocaleTimeString()}
          </div>
        )}

        {!isMobile && (live.channels?.length ?? 0) > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[12px]" style={{ color: COLORS.muted }}>Inbox:</span>
            <select
              value={live.channelId ?? ''}
              onChange={(e) => live.setChannelId(e.target.value || null)}
              className="text-[12px] px-2 py-1.5 rounded-lg outline-none cursor-pointer"
              style={{ background: '#f0f9ff', border: '1px solid ' + COLORS.border, color: COLORS.text }}
            >
              <option value="">All Numbers</option>
              {live.channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.displayName}{ch.phoneNumber ? ' (' + ch.phoneNumber + ')' : ''}{ch.isDefault ? ' *' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
        {!isMobile && (
          <div className="flex items-center gap-1.5">
            <span className="text-[12px]" style={{ color: COLORS.muted }}>Staff:</span>
            <select
              value={live.staffId ?? ''}
              onChange={(e) => live.setStaffId(e.target.value || null)}
              className="text-[12px] px-2 py-1.5 rounded-lg outline-none cursor-pointer"
              style={{ background: '#f1f5f9', border: '1px solid ' + COLORS.border, color: COLORS.text }}
            >
              <option value="">— Select —</option>
              {STAFF_MEMBERS.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <button
              onClick={() => setPerfOpen(true)}
              className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg cursor-pointer"
              style={{ background: '#eef2ff', color: '#4338ca' }}
            >
              📊 Staff Stats
            </button>
          </div>
        )}

        <div className="flex-1" />

        {!isMobile && (
          <button
            onClick={() => setStartOpen(true)}
            className="px-3 py-1.5 text-[12px] font-medium rounded-lg text-white cursor-pointer"
            style={{ background: '#6366f1' }}
          >
            + New
          </button>
        )}
        <button
          onClick={() => setBackupsOpen(true)}
          className="px-2 py-1.5 text-[11px] rounded-lg cursor-pointer"
          style={{ background: '#ecfdf5', color: '#065f46' }}
        >
          💾{isMobile ? '' : ' Backups'}
        </button>
        <button
          onClick={() => live.refresh()}
          className="px-2 py-1.5 text-[11px] rounded-lg cursor-pointer"
          style={{ background: '#f1f5f9', color: COLORS.text }}
          disabled={live.loading}
        >
          {live.loading ? '⏳' : '↻'}{isMobile ? '' : ' Refresh'}
        </button>
        {!isMobile && (
          <div
            className="px-3 py-1.5 rounded-lg text-[11px]"
            style={{ background: '#f8fafc', color: COLORS.muted }}
          >
            {statsSummary}
          </div>
        )}
      </div>

      {isMobile && (
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          {(live.channels?.length ?? 0) > 0 && (
            <select
              value={live.channelId ?? ''}
              onChange={(e) => live.setChannelId(e.target.value || null)}
              className="text-[11px] px-2 py-1.5 rounded-lg outline-none cursor-pointer flex-1 min-w-0"
              style={{ background: '#f0f9ff', border: '1px solid ' + COLORS.border, color: COLORS.text }}
            >
              <option value="">All Numbers</option>
              {live.channels.map((ch) => (
                <option key={ch.id} value={ch.id}>{ch.displayName}</option>
              ))}
            </select>
          )}
          <select
            value={live.staffId ?? ''}
            onChange={(e) => live.setStaffId(e.target.value || null)}
            className="text-[11px] px-2 py-1.5 rounded-lg outline-none cursor-pointer flex-1 min-w-0"
            style={{ background: '#f1f5f9', border: '1px solid ' + COLORS.border, color: COLORS.text }}
          >
            <option value="">Staff</option>
            {STAFF_MEMBERS.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <button
            onClick={() => setStartOpen(true)}
            className="px-3 py-1.5 text-[11px] font-medium rounded-lg text-white cursor-pointer"
            style={{ background: '#6366f1' }}
          >
            + New
          </button>
        </div>
      )}

      {/* Main inbox area */}
      <div
        className="rounded-xl overflow-hidden border"
        style={{
          borderColor: COLORS.border,
          background: COLORS.card,
          height: isMobile ? 'calc(100vh - 180px)' : 'calc(100vh - 220px)',
          minHeight: isMobile ? '400px' : '500px',
        }}
      >
        {isMobile ? (
          <div className="h-full flex flex-col">
            {mobileView === 'list' && (
              <ConversationList
                conversations={conversations}
                selectedId={selectedId}
                onSelect={handleSelectConversation}
                filter={filter}
                onFilterChange={setFilter}
                searchHitIds={live.usingMock ? undefined : live.searchHitIds}
                searchResults={live.usingMock ? undefined : live.searchResults}
                onSearch={live.usingMock ? undefined : live.searchMessages}
                onSearchResults={handleSearchResults}
                hasMore={live.hasMoreConversations}
                loadingMore={live.loadingMore}
                onLoadMore={live.loadMoreConversations}
              />
            )}
            {mobileView === 'chat' && (
              <div className="flex flex-col h-full">
                <div
                  className="flex items-center gap-2 px-3 py-2 border-b flex-shrink-0"
                  style={{ borderColor: COLORS.border, background: '#f8fafc' }}
                >
                  <button
                    onClick={handleMobileBack}
                    className="px-2 py-1 text-[13px] rounded-lg cursor-pointer"
                    style={{ background: '#eef2ff', color: '#4338ca' }}
                  >
                    ← Back
                  </button>
                  <div className="flex-1 min-w-0">
                    <span className="text-[13px] font-semibold truncate block" style={{ color: COLORS.text }}>
                      {selectedConv?.customerName || selectedConv?.customerPhone || 'Chat'}
                    </span>
                  </div>
                  {selectedConv && (
                    <button
                      onClick={handleMobileCustomer}
                      className="px-2 py-1 text-[12px] rounded-lg cursor-pointer"
                      style={{ background: '#f0f9ff', color: '#0369a1' }}
                    >
                      👤 Info
                    </button>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  {selectedConv ? (
                    <ChatThread
                      conversation={selectedConv}
                      messages={messages}
                      onApprove={async (id, edited) => {
                        if (live.usingMock) { alert('Mock mode'); return false }
                        return live.approve(id, edited)
                      }}
                      onTakeOver={async (reason) => {
                        if (live.usingMock) { alert('Mock mode'); return false }
                        return live.takeOver(selectedConv.id, reason)
                      }}
                      onSend={async (content) => {
                        if (live.usingMock) { alert('Mock mode'); return false }
                        return live.sendMessage(selectedConv.id, content)
                      }}
                      onSendMedia={
                        live.usingMock
                          ? undefined
                          : async (file, caption) => live.sendMedia(selectedConv.id, file, caption)
                      }
                      onToggleBot={
                        live.usingMock
                          ? undefined
                          : (paused) => live.toggleBot(selectedConv.id, paused)
                      }
                      onDeleteMessage={live.usingMock ? undefined : live.deleteMessage}
                      hasMoreMessages={live.hasMoreMessages}
                      loadingMoreMessages={live.loadingMoreMessages}
                      onLoadMoreMessages={live.loadMoreMessages}
                    />
                  ) : (
                    <div className="flex items-center justify-center h-full">
                      <p className="text-[14px]" style={{ color: COLORS.muted }}>Select a conversation</p>
                    </div>
                  )}
                </div>
              </div>
            )}
            {mobileView === 'customer' && selectedConv && (
              <div className="flex flex-col h-full">
                <div
                  className="flex items-center gap-2 px-3 py-2 border-b flex-shrink-0"
                  style={{ borderColor: COLORS.border, background: '#f8fafc' }}
                >
                  <button
                    onClick={() => setMobileView('chat')}
                    className="px-2 py-1 text-[13px] rounded-lg cursor-pointer"
                    style={{ background: '#eef2ff', color: '#4338ca' }}
                  >
                    ← Chat
                  </button>
                  <span className="text-[13px] font-semibold" style={{ color: COLORS.text }}>
                    Customer Info
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto">
                  <CustomerPanel
                    conversation={selectedConv}
                    onAddTag={live.usingMock ? undefined : (t) => live.addTag(selectedConv.customerId, t)}
                    onRemoveTag={live.usingMock ? undefined : (t) => live.removeTag(selectedConv.customerId, t)}
                    onSaveNote={live.usingMock ? undefined : (n) => live.setNotes(selectedConv.customerId, n)}
                    onSetPriority={live.usingMock ? undefined : (p) => live.setPriority(selectedConv.id, p)}
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-full">
            <div className="w-[300px] flex-shrink-0">
              <ConversationList
                conversations={conversations}
                selectedId={selectedId}
                onSelect={setSelectedId}
                filter={filter}
                onFilterChange={setFilter}
                searchHitIds={live.usingMock ? undefined : live.searchHitIds}
                searchResults={live.usingMock ? undefined : live.searchResults}
                onSearch={live.usingMock ? undefined : live.searchMessages}
                onSearchResults={handleSearchResults}
                hasMore={live.hasMoreConversations}
                loadingMore={live.loadingMore}
                onLoadMore={live.loadMoreConversations}
              />
            </div>

            <div className="flex-1 min-w-0">
              {selectedConv ? (
                <ChatThread
                  conversation={selectedConv}
                  messages={messages}
                  onApprove={async (id, edited) => {
                    if (live.usingMock) {
                      alert('Mock mode - approve works once Supabase is connected.')
                      return false
                    }
                    return live.approve(id, edited)
                  }}
                  onTakeOver={async (reason) => {
                    if (live.usingMock) {
                      alert('Mock mode - take-over works once Supabase is connected.')
                      return false
                    }
                    return live.takeOver(selectedConv.id, reason)
                  }}
                  onSend={async (content) => {
                    if (live.usingMock) {
                      alert('Mock mode - composer works once Supabase is connected.')
                      return false
                    }
                    return live.sendMessage(selectedConv.id, content)
                  }}
                  onSendMedia={
                    live.usingMock
                      ? undefined
                      : async (file, caption) => live.sendMedia(selectedConv.id, file, caption)
                  }
                  onToggleBot={
                    live.usingMock
                      ? undefined
                      : (paused) => live.toggleBot(selectedConv.id, paused)
                  }
                  onDeleteMessage={live.usingMock ? undefined : live.deleteMessage}
                  hasMoreMessages={live.hasMoreMessages}
                  loadingMoreMessages={live.loadingMoreMessages}
                  onLoadMoreMessages={live.loadMoreMessages}
                />
              ) : (
                <div className="flex items-center justify-center h-full">
                  <p className="text-[14px]" style={{ color: COLORS.muted }}>
                    {live.loading ? 'Loading conversations...' : 'Select a conversation to view'}
                  </p>
                </div>
              )}
            </div>

            {selectedConv && (
              <div className="w-[260px] flex-shrink-0">
                <CustomerPanel
                  conversation={selectedConv}
                  onAddTag={
                    live.usingMock
                      ? undefined
                      : (t) => live.addTag(selectedConv.customerId, t)
                  }
                  onRemoveTag={
                    live.usingMock
                      ? undefined
                      : (t) => live.removeTag(selectedConv.customerId, t)
                  }
                  onSaveNote={
                    live.usingMock
                      ? undefined
                      : (n) => live.setNotes(selectedConv.customerId, n)
                  }
                  onSetPriority={
                    live.usingMock
                      ? undefined
                      : (p) => live.setPriority(selectedConv.id, p)
                  }
                />
              </div>
            )}
          </div>
        )}
      </div>

      <StartConversationModal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        channelId={live.channelId ?? undefined}
        onCreated={(convId) => {
          live.setSelectedId(convId)
          live.refresh()
        }}
      />


      <StaffPerformance open={perfOpen} onClose={() => setPerfOpen(false)} />
      <BackupPanel open={backupsOpen} onClose={() => setBackupsOpen(false)} />
    </div>
  )
}
