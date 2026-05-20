'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { COLORS, PRIORITY_CONFIG } from '@/lib/constants'
import type { InboxConversation } from '@/lib/chat/inbox-types'

const STATUS_STYLES = {
  needs_review: { dot: '#dc2626', bg: '#fef2f2', label: 'Needs Review' },
  active: { dot: '#059669', bg: '#f0fdf4', label: 'Active' },
  escalated: { dot: '#d97706', bg: '#fffbeb', label: 'Escalated' },
  resolved: { dot: '#94a3b8', bg: '#f8fafc', label: 'Resolved' },
} as const

const CHANNEL_ICON = {
  whatsapp: String.fromCodePoint(0x1F4F1),
  instagram: String.fromCodePoint(0x1F4F8),
  messenger: String.fromCodePoint(0x1F4AC),
  email: String.fromCodePoint(0x2709, 0xFE0F),
  web: String.fromCodePoint(0x1F310),
} as const

type Props = {
  conversations: InboxConversation[]
  selectedId: string | null
  onSelect: (id: string) => void
  filter: string
  onFilterChange: (filter: string) => void
  searchHitIds?: string[] | null
  searchResults?: InboxConversation[] | null
  onSearch?: (query: string) => void
  onSearchResults?: (convs: InboxConversation[]) => void
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
}

export default function ConversationList({
  conversations,
  selectedId,
  onSelect,
  filter,
  onFilterChange,
  searchHitIds,
  searchResults,
  onSearch,
  onSearchResults,
  hasMore,
  loadingMore,
  onLoadMore,
}: Props) {
  const [search, setSearch] = useState('')
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  // Self-contained search: calls API directly and stores results locally
  const [localSearchResults, setLocalSearchResults] = useState<InboxConversation[] | null>(null)
  const [searchLoading, setSearchLoading] = useState(false)

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearch(value)
      if (debounceRef.current) clearTimeout(debounceRef.current)
      if (!value.trim()) {
        setLocalSearchResults(null)
        setSearchLoading(false)
        onSearch?.('')
        return
      }
      setSearchLoading(true)
      debounceRef.current = setTimeout(async () => {
        try {
          const params = new URLSearchParams({ q: value.trim(), limit: '50' })
          const res = await fetch(`/api/inbox/search?${params}`, { cache: 'no-store' })
          const json = await res.json()
          console.log('[search] API response:', json.success, 'convs:', json.conversations?.length ?? 0)
          if (json.success && json.conversations) {
            const convs = json.conversations as InboxConversation[]
            setLocalSearchResults(convs)
            onSearchResults?.(convs)
          } else {
            setLocalSearchResults([])
          }
        } catch (e) {
          console.error('[search] fetch error:', e)
          setLocalSearchResults([])
        } finally {
          setSearchLoading(false)
        }
        // Also notify parent hook (for legacy searchHitIds)
        onSearch?.(value)
      }, 300)
    },
    [onSearch, onSearchResults],
  )

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  const allTags = useMemo(() => {
    const tagSet = new Set<string>()
    conversations.forEach((c) => (c.tags ?? []).forEach((t) => tagSet.add(t)))
    return [...tagSet].sort()
  }, [conversations])

  // 24h window check — blocked chats should NOT count as unread
  const isBlocked24h = useCallback((c: InboxConversation) => {
    if (!c.lastCustomerAtIso) return false
    const last = new Date(c.lastCustomerAtIso).getTime()
    return Date.now() - last > 24 * 60 * 60 * 1000
  }, [])

  const unreadCount = useMemo(() => conversations.filter((c) => c.unread && !isBlocked24h(c)).length, [conversations, isBlocked24h])
  const readCount = useMemo(() => conversations.filter((c) => !c.unread || isBlocked24h(c)).length, [conversations, isBlocked24h])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const isSearching = q.length > 0

    // When searching, use results fetched directly from API
    if (isSearching && localSearchResults !== null) {
      return localSearchResults
    }

    // If searching but API results not back yet, do quick local filter while waiting
    if (isSearching) {
      return conversations.filter((c) => {
        const hay = [c.customerName, c.customerPhone, c.igHandle, c.lastMessage, c.intent, ...c.tags]
          .filter(Boolean).join(' ').toLowerCase()
        return hay.includes(q)
      })
    }

    // Normal mode — apply status/read/tag filters
    let list = conversations
    if (filter !== 'all') list = list.filter((c) => c.status === filter)
    if (readFilter === 'unread') list = list.filter((c) => c.unread && !isBlocked24h(c))
    else if (readFilter === 'read') list = list.filter((c) => !c.unread || isBlocked24h(c))
    if (tagFilter) list = list.filter((c) => (c.tags ?? []).includes(tagFilter))

    return [...list].sort((a, b) => {
      const pa = PRIORITY_CONFIG[a.priority]?.sortOrder ?? 9
      const pb = PRIORITY_CONFIG[b.priority]?.sortOrder ?? 9
      return pa - pb
    })
  }, [conversations, filter, readFilter, tagFilter, search, localSearchResults, isBlocked24h])

  // Infinite scroll — trigger loadMore when sentinel is visible
  useEffect(() => {
    if (!hasMore || !onLoadMore || loadingMore) return
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMore()
      },
      { threshold: 0.1 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [hasMore, onLoadMore, loadingMore, filtered.length])

  return (
    <div className="flex flex-col h-full border-r" style={{ borderColor: COLORS.border }}>
      {/* Search */}
      <div className="p-2 border-b" style={{ borderColor: COLORS.border }}>
        <input
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Search name, phone, or any word in messages..."
          className="w-full text-[12px] px-3 py-1.5 rounded-md outline-none focus:ring-2"
          style={{ background: '#f8fafc', border: `1px solid ${COLORS.border}` }}
        />
      </div>

      {/* Status filters */}
      <div
        className="p-2 border-b flex gap-1.5 flex-wrap"
        style={{ borderColor: COLORS.border }}
      >
        {['all', 'needs_review', 'active', 'escalated', 'resolved'].map((f) => {
          const count =
            f === 'all'
              ? conversations.length
              : conversations.filter((c) => c.status === f).length
          return (
            <button
              key={f}
              onClick={() => onFilterChange(f)}
              className="px-2.5 py-1 text-[11px] font-medium rounded-full transition-colors cursor-pointer"
              style={{
                background: filter === f ? '#6366f1' : '#f1f5f9',
                color: filter === f ? '#fff' : COLORS.muted,
              }}
            >
              {f === 'all'
                ? 'All'
                : f === 'needs_review'
                ? String.fromCodePoint(0x1F534) + ' Review'
                : f === 'active'
                ? String.fromCodePoint(0x1F7E2) + ' Active'
                : f === 'escalated'
                ? String.fromCodePoint(0x1F7E1) + ' Escalated'
                : String.fromCodePoint(0x2705) + ' Resolved'}
              <span className="ml-1 font-bold">{count}</span>
            </button>
          )
        })}
      </div>

      {/* Read / Unread filter */}
      <div
        className="px-2 py-1.5 border-b flex gap-1.5 items-center"
        style={{ borderColor: COLORS.border }}
      >
        {(['all', 'unread', 'read'] as const).map((rf) => {
          const count = rf === 'all' ? conversations.length : rf === 'unread' ? unreadCount : readCount
          // Unread gets a distinct red/orange color so it stands out
          const isUnread = rf === 'unread'
          const isActive = readFilter === rf
          let bg: string, fg: string, borderColor: string
          if (isActive) {
            bg = isUnread ? '#dc2626' : '#6366f1'
            fg = '#fff'
            borderColor = isUnread ? '#dc2626' : '#6366f1'
          } else {
            bg = isUnread && unreadCount > 0 ? '#fef2f2' : '#f8fafc'
            fg = isUnread && unreadCount > 0 ? '#dc2626' : COLORS.muted
            borderColor = isUnread && unreadCount > 0 ? '#fca5a5' : COLORS.border
          }
          return (
            <button
              key={rf}
              onClick={() => setReadFilter(rf)}
              className="px-2 py-0.5 text-[10px] font-medium rounded-full transition-colors cursor-pointer"
              style={{
                background: bg,
                color: fg,
                border: `1px solid ${borderColor}`,
              }}
            >
              {rf === 'all' ? 'All' : rf === 'unread' ? String.fromCodePoint(0x25CF) + ' Unread' : String.fromCodePoint(0x25CB) + ' Read'}
              <span className="ml-1 font-bold">{count}</span>
            </button>
          )
        })}
      </div>

      {/* Tag filters */}
      {allTags.length > 0 && (
        <div
          className="px-2 py-1.5 border-b flex gap-1 items-center overflow-x-auto"
          style={{ borderColor: COLORS.border }}
        >
          <span className="text-[10px] flex-shrink-0" style={{ color: COLORS.muted }}>Tags:</span>
          <button
            onClick={() => setTagFilter(null)}
            className="px-2 py-0.5 text-[10px] font-medium rounded-full transition-colors cursor-pointer flex-shrink-0"
            style={{
              background: tagFilter === null ? '#6366f1' : '#f8fafc',
              color: tagFilter === null ? '#fff' : COLORS.muted,
              border: `1px solid ${tagFilter === null ? '#6366f1' : COLORS.border}`,
            }}
          >
            All
          </button>
          {allTags.map((tag) => {
            const isActive = tagFilter === tag
            const tagCount = conversations.filter((c) => c.tags.includes(tag)).length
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
              <button
                key={tag}
                onClick={() => setTagFilter(isActive ? null : tag)}
                className="px-2 py-0.5 text-[10px] font-medium rounded-full transition-colors cursor-pointer flex-shrink-0"
                style={{
                  background: isActive ? fg : bg,
                  color: isActive ? '#fff' : fg,
                  border: `1.5px solid ${fg}`,
                }}
              >
                {tag} <span className="font-bold">{tagCount}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 && (
          <div className="p-6 text-center text-sm" style={{ color: COLORS.muted }}>
            {searchLoading ? 'Searching...' : search.trim() ? 'No results found' : 'No conversations'}
          </div>
        )}
        {filtered.map((conv) => {
          const statusStyle = STATUS_STYLES[conv.status]
          const displayName = conv.customerName || conv.customerPhone || 'Unknown'
          return (
            <button
              key={conv.id}
              onClick={() => onSelect(conv.id)}
              className="w-full text-left p-3 border-b transition-colors cursor-pointer"
              style={{
                borderColor: COLORS.border,
                background:
                  selectedId === conv.id
                    ? '#eef2ff'
                    : conv.unread
                    ? '#fafbff'
                    : COLORS.card,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ background: statusStyle.dot }}
                  />
                  <span
                    className="font-medium text-[13px] truncate"
                    style={{ color: COLORS.text }}
                  >
                    {displayName}
                  </span>
                  <span className="text-[11px]">{CHANNEL_ICON[conv.channel] ?? String.fromCodePoint(0x1F4AC)}</span>
                  {conv.priority && conv.priority !== 'active' && (
                    <span
                      className="text-[9px] px-1.5 py-0.5 rounded-full font-semibold"
                      style={{
                        background: PRIORITY_CONFIG[conv.priority]?.bg ?? '#f1f5f9',
                        color: PRIORITY_CONFIG[conv.priority]?.color ?? COLORS.muted,
                      }}
                    >
                      {PRIORITY_CONFIG[conv.priority]?.icon} {PRIORITY_CONFIG[conv.priority]?.label}
                    </span>
                  )}
                </div>
                <span
                  className="text-[11px] flex-shrink-0"
                  style={{ color: COLORS.muted }}
                >
                  {conv.lastMessageAt}
                </span>
              </div>
              <p
                className="text-[12px] mt-1 truncate"
                style={{ color: COLORS.muted }}
                dir="auto"
              >
                {conv.lastMessage}
              </p>
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                {conv.pendingReviewCount > 0 && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
                    style={{ background: '#fee2e2', color: '#991b1b' }}
                  >
                    {conv.pendingReviewCount} draft
                  </span>
                )}
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded"
                  style={{ background: '#f1f5f9', color: COLORS.muted }}
                >
                  {conv.intent}
                </span>
                {conv.model?.includes('opus') && (
                  <span
                    className="text-[10px] px-1.5 py-0.5 rounded"
                    style={{ background: '#fef3c7', color: '#92400e' }}
                  >
                    Opus
                  </span>
                )}
                {conv.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[10px] px-1.5 py-0.5 rounded"
                    style={{
                      background:
                        tag === 'vip'
                          ? '#dbeafe'
                          : tag === 'complainer'
                          ? '#fee2e2'
                          : '#f1f5f9',
                      color:
                        tag === 'vip'
                          ? '#1e40af'
                          : tag === 'complainer'
                          ? '#991b1b'
                          : COLORS.muted,
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </button>
          )
        })}

        {/* Infinite scroll sentinel */}
        {hasMore && (
          <div ref={sentinelRef} className="p-4 text-center">
            {loadingMore ? (
              <span className="text-[12px]" style={{ color: COLORS.muted }}>Loading more...</span>
            ) : (
              <span className="text-[12px]" style={{ color: COLORS.muted }}>Scroll for more</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
