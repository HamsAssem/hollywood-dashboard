'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { STAFF_MEMBERS } from '@/lib/constants'
import type {
  InboxConversation,
  InboxMessage,
  Priority,
} from '@/lib/chat/inbox-types'

type StatsPayload = {
  handledToday: number
  autoSentPct: number
  costUsdToday: number
  editedDraftsToday: number
  pendingReview: number
  escalated: number
}

export interface WaChannelOption {
  id: string
  displayName: string
  phoneNumber: string | null
  isDefault: boolean
}

export interface InboxLiveState {
  conversations: InboxConversation[]
  messages: InboxMessage[]
  stats: StatsPayload | null
  loading: boolean
  usingMock: boolean
  error: string | null
  lastUpdated: string | null
  selectedId: string | null
  staffId: string | null
  channelId: string | null
  channels: WaChannelOption[]
  searchHitIds: string[] | null
  searchResults: InboxConversation[] | null
  hasMoreConversations: boolean
  loadingMore: boolean
  hasMoreMessages: boolean
  loadingMoreMessages: boolean
  setSelectedId: (id: string | null) => void
  setStaffId: (id: string | null) => void
  setChannelId: (id: string | null) => void
  searchMessages: (query: string) => Promise<void>
  refresh: () => Promise<void>
  loadMoreConversations: () => Promise<void>
  loadMoreMessages: () => Promise<void>
  approve: (messageId: string, editedContent?: string) => Promise<boolean>
  takeOver: (conversationId: string, reason?: string) => Promise<boolean>
  sendMessage: (conversationId: string, content: string) => Promise<boolean>
  sendMedia: (conversationId: string, file: File, caption?: string) => Promise<boolean>
  addTag: (customerId: string, tag: string) => Promise<boolean>
  removeTag: (customerId: string, tag: string) => Promise<boolean>
  setNotes: (customerId: string, notes: string) => Promise<boolean>
  setPriority: (conversationId: string, priority: Priority) => Promise<boolean>
  toggleBot: (conversationId: string, paused: boolean) => Promise<boolean>
  deleteMessage: (messageId: string, mode: 'for_me' | 'for_all') => Promise<boolean>
  editMessage: (messageId: string, newContent: string) => Promise<boolean>
  markRead: (conversationId: string) => void
}

export function useInboxLive(): InboxLiveState {
  const [conversations, setConversations] = useState<InboxConversation[]>([])
  const [messages, setMessages] = useState<InboxMessage[]>([])
  const [stats, setStats] = useState<StatsPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [usingMock, setUsingMock] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [searchHitIds, setSearchHitIds] = useState<string[] | null>(null)
  const [searchResults, setSearchResults] = useState<InboxConversation[] | null>(null)
  const [staffId, setStaffIdState] = useState<string | null>(null)
  const [channelId, setChannelIdState] = useState<string | null>(null)
  const [channels, setChannels] = useState<WaChannelOption[]>([])
  const [hasMoreConversations, setHasMoreConversations] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMoreMessages, setHasMoreMessages] = useState(false)
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false)

  const CONV_PAGE_SIZE = 50
  const MSG_PAGE_SIZE = 50

  const retryCount = useRef(0)
  const selectedRef = useRef<string | null>(null)
  selectedRef.current = selectedId
  const staffRef = useRef<string | null>(null)
  staffRef.current = staffId
  const channelRef = useRef<string | null>(null)
  channelRef.current = channelId
  const refreshRef = useRef<() => Promise<void>>(() => Promise.resolve())

  const setStaffId = useCallback((id: string | null) => {
    setStaffIdState(id)
    if (typeof window !== 'undefined') {
      if (id) localStorage.setItem('bb-staff-id', id)
      else localStorage.removeItem('bb-staff-id')
    }
  }, [])

  const setChannelId = useCallback((id: string | null) => {
    setChannelIdState(id)
    if (typeof window !== 'undefined') {
      if (id) localStorage.setItem('bb-channel-id', id)
      else localStorage.removeItem('bb-channel-id')
    }
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('bb-staff-id')
      if (saved) setStaffIdState(saved)
      const savedChannel = localStorage.getItem('bb-channel-id')
      if (savedChannel) setChannelIdState(savedChannel)
    }
  }, [])

  const fetchChannels = useCallback(async () => {
    try {
      const res = await fetch('/api/inbox/channels', { cache: 'no-store' })
      const json = await res.json()
      if (json.success && json.data) {
        return (json.data as Array<{ id: string; display_name: string; phone_number: string | null; is_default: boolean }>).map((c) => ({
          id: c.id,
          displayName: c.display_name,
          phoneNumber: c.phone_number,
          isDefault: c.is_default,
        }))
      }
    } catch { /* channels are non-fatal */ }
    return []
  }, [])

  const fetchConversations = useCallback(async (offset = 0, limit = CONV_PAGE_SIZE) => {
    const chId = channelRef.current
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
    if (chId) params.set('channel_id', chId)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    try {
      const res = await fetch(`/api/inbox/conversations?${params}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error ?? 'conversations fetch failed')
      return {
        data: json.data as InboxConversation[],
        hasMore: json.pagination?.hasMore ?? false,
      }
    } finally {
      clearTimeout(timeout)
    }
  }, [])

  const fetchMessages = useCallback(async (id: string, limit = MSG_PAGE_SIZE, before?: string) => {
    const params = new URLSearchParams({ conversation_id: id, limit: String(limit) })
    if (before) params.set('before', before)
    const res = await fetch(`/api/inbox/messages?${params}`, {
      cache: 'no-store',
    })
    const json = await res.json()
    if (!json.success) throw new Error(json.error ?? 'messages fetch failed')
    return {
      data: json.data as InboxMessage[],
      hasMore: json.pagination?.hasMore ?? false,
    }
  }, [])

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/inbox/stats', { cache: 'no-store' })
      const json = await res.json()
      if (json.success) return json.data as StatsPayload
    } catch {
      /* stats are non-fatal */
    }
    return null
  }, [])

  const refresh = useCallback(async () => {
    setError(null)
    try {
      const [convResult, s, chs] = await Promise.all([fetchConversations(), fetchStats(), fetchChannels()])
      setConversations(convResult.data)
      setHasMoreConversations(convResult.hasMore)
      setStats(s)
      if (chs.length > 0) setChannels(chs)
      setUsingMock(false)
      setLastUpdated(new Date().toISOString())
      const current = selectedRef.current
      const convs = convResult.data
      const targetId =
        current && convs.some((c) => c.id === current) ? current : convs[0]?.id ?? null
      if (targetId !== current) setSelectedId(targetId)
      if (targetId) {
        const msgResult = await fetchMessages(targetId)
        setMessages(msgResult.data)
        setHasMoreMessages(msgResult.hasMore)
      } else {
        setMessages([])
        setHasMoreMessages(false)
      }
      retryCount.current = 0 // reset on success
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setError(msg)
      // Exponential backoff: 2s, 4s, 8s, 16s, max 30s
      const delay = Math.min(2000 * Math.pow(2, retryCount.current), 30000)
      retryCount.current += 1
      setTimeout(() => { refreshRef.current() }, delay)
    } finally {
      setLoading(false)
    }
  }, [fetchConversations, fetchMessages, fetchStats, fetchChannels])

  refreshRef.current = refresh

  const loadMoreConversations = useCallback(async () => {
    if (loadingMore || !hasMoreConversations) return
    setLoadingMore(true)
    try {
      const result = await fetchConversations(conversations.length, CONV_PAGE_SIZE)
      setConversations((prev) => {
        const existingIds = new Set(prev.map((c) => c.id))
        const newOnes = result.data.filter((c) => !existingIds.has(c.id))
        return [...prev, ...newOnes]
      })
      setHasMoreConversations(result.hasMore)
    } catch { /* non-fatal */ }
    finally { setLoadingMore(false) }
  }, [fetchConversations, conversations.length, loadingMore, hasMoreConversations])

  const loadMoreMessages = useCallback(async () => {
    if (loadingMoreMessages || !hasMoreMessages || !selectedId || messages.length === 0) return
    setLoadingMoreMessages(true)
    try {
      const oldest = messages[0]
      const result = await fetchMessages(selectedId, MSG_PAGE_SIZE, oldest.timestampIso)
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id))
        const newOnes = result.data.filter((m) => !existingIds.has(m.id))
        return [...newOnes, ...prev]
      })
      setHasMoreMessages(result.hasMore)
    } catch { /* non-fatal */ }
    finally { setLoadingMoreMessages(false) }
  }, [fetchMessages, selectedId, messages, loadingMoreMessages, hasMoreMessages])

  useEffect(() => {
    refreshRef.current()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId])

  useEffect(() => {
    if (!selectedId) {
      setMessages([])
      setHasMoreMessages(false)
      return
    }
    let cancelled = false
    fetchMessages(selectedId)
      .then((result) => {
        if (!cancelled) {
          setMessages(result.data)
          setHasMoreMessages(result.hasMore)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedId, fetchMessages])

  useEffect(() => {
    let cancelled = false
    refreshRef.current()

    // Conversation changes → lightweight refresh of conversation list only
    // NEVER changes selectedId — that's user-driven only
    const convTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const debouncedConvRefetch = () => {
      if (convTimer.current) clearTimeout(convTimer.current)
      convTimer.current = setTimeout(async () => {
        if (cancelled) return
        try {
          const result = await fetchConversations()
          setConversations(result.data)
          setHasMoreConversations(result.hasMore)
          setLastUpdated(new Date().toISOString())
        } catch { /* non-fatal */ }
      }, 1500)
    }

    // Stats refresh — separate, less frequent timer
    const statsTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const debouncedStatsRefetch = () => {
      if (statsTimer.current) clearTimeout(statsTimer.current)
      statsTimer.current = setTimeout(async () => {
        if (cancelled) return
        try {
          const s = await fetchStats()
          if (s) setStats(s)
        } catch { /* non-fatal */ }
      }, 5000)
    }

    // Message changes → only refetch messages for the selected conversation
    const msgTimer = { current: null as ReturnType<typeof setTimeout> | null }
    const debouncedMsgRefetch = (payload: { new?: { conversation_id?: string } }) => {
      if (msgTimer.current) clearTimeout(msgTimer.current)
      msgTimer.current = setTimeout(async () => {
        if (cancelled) return
        const sel = selectedRef.current
        // Only refetch if the changed message belongs to the selected conversation
        const changedConvId = (payload?.new as Record<string, unknown>)?.conversation_id as string | undefined
        if (sel && (!changedConvId || changedConvId === sel)) {
          try {
            const result = await fetchMessages(sel)
            setMessages(result.data)
            setHasMoreMessages(result.hasMore)
          } catch { /* non-fatal */ }
        }
      }, 400)
    }

    const channel = supabase
      .channel('inbox-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'chat', table: 'messages' },
        (payload) => {
          debouncedMsgRefetch(payload as { new?: { conversation_id?: string } })
          debouncedConvRefetch()  // Update conversation list for last_message preview
          debouncedStatsRefetch() // Update stats less frequently
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'chat', table: 'conversations' },
        () => {
          debouncedConvRefetch()
          debouncedStatsRefetch()
        },
      )
      .subscribe()

    return () => {
      cancelled = true
      if (convTimer.current) clearTimeout(convTimer.current)
      if (msgTimer.current) clearTimeout(msgTimer.current)
      if (statsTimer.current) clearTimeout(statsTimer.current)
      supabase.removeChannel(channel)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const approve = useCallback(
    async (messageId: string, editedContent?: string) => {
      const res = await fetch('/api/inbox/approve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message_id: messageId,
          edited_content: editedContent,
          staff_id: staffRef.current,
        }),
      })
      const json = await res.json()
      if (json.success) {
        const sel = selectedRef.current
        if (sel) {
          try {
            const result = await fetchMessages(sel)
            setMessages(result.data)
            setHasMoreMessages(result.hasMore)
          } catch { /* non-fatal */ }
        }
        await refresh()
      }
      return Boolean(json.success)
    },
    [refresh, fetchMessages],
  )

  const takeOver = useCallback(
    async (conversationId: string, reason?: string) => {
      const res = await fetch('/api/inbox/take-over', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          conversation_id: conversationId,
          reason,
          staff_id: staffRef.current,
        }),
      })
      const json = await res.json()
      if (json.success) await refresh()
      return Boolean(json.success)
    },
    [refresh],
  )

  const sendMessage = useCallback(
    async (conversationId: string, content: string) => {
      const staffName =
        STAFF_MEMBERS.find((s) => s.id === staffRef.current)?.name ?? null
      const optimistic: InboxMessage = {
        id: `optimistic-${Date.now()}`,
        conversationId,
        role: 'staff',
        content: content.trim(),
        timestamp: new Date().toLocaleTimeString('en-EG', {
          timeZone: 'Africa/Cairo',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
        timestampIso: new Date().toISOString(),
        wasSent: false,
        staffName,
      }
      setMessages((prev) => [...prev, optimistic])

      const res = await fetch('/api/inbox/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          conversation_id: conversationId,
          content,
          staff_id: staffRef.current,
        }),
      })
      const json = await res.json()

      // Refetch messages for this conversation (replace optimistic with real)
      try {
        const result = await fetchMessages(conversationId)
        setMessages(result.data)
        setHasMoreMessages(result.hasMore)
      } catch { /* non-fatal, refresh will catch up */ }

      // Lightweight conversation list update — does NOT change selectedId
      try {
        const convResult = await fetchConversations()
        setConversations(convResult.data)
        setHasMoreConversations(convResult.hasMore)
        setLastUpdated(new Date().toISOString())
      } catch { /* non-fatal */ }

      return Boolean(json.success)
    },
    [fetchMessages, fetchConversations],
  )

  const sendMedia = useCallback(
    async (conversationId: string, file: File, caption?: string) => {
      const formData = new FormData()
      formData.append('conversation_id', conversationId)
      formData.append('file', file)
      if (caption) formData.append('caption', caption)
      if (staffRef.current) formData.append('staff_id', staffRef.current)

      let json: { success: boolean; error?: string }
      try {
        const res = await fetch('/api/inbox/send-media', {
          method: 'POST',
          body: formData,
        })
        json = await res.json()
      } catch (e) {
        const errMsg = e instanceof Error ? e.message : String(e)
        alert(`Failed to send media: ${errMsg}`)
        return false
      }

      if (!json.success) {
        alert(`Media send failed: ${json.error ?? 'Unknown error'}`)
      }

      try {
        const result = await fetchMessages(conversationId)
        setMessages(result.data)
        setHasMoreMessages(result.hasMore)
      } catch { /* non-fatal */ }

      // Lightweight conversation list update — does NOT change selectedId
      try {
        const convResult = await fetchConversations()
        setConversations(convResult.data)
        setHasMoreConversations(convResult.hasMore)
        setLastUpdated(new Date().toISOString())
      } catch { /* non-fatal */ }

      return Boolean(json.success)
    },
    [fetchMessages, fetchConversations],
  )

  const addTag = useCallback(
    async (customerId: string, tag: string) => {
      const res = await fetch('/api/inbox/customer', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customer_id: customerId, add_tag: tag }),
      })
      const json = await res.json()
      if (json.success) await refresh()
      return Boolean(json.success)
    },
    [refresh],
  )

  const removeTag = useCallback(
    async (customerId: string, tag: string) => {
      const res = await fetch('/api/inbox/customer', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customer_id: customerId, remove_tag: tag }),
      })
      const json = await res.json()
      if (json.success) await refresh()
      return Boolean(json.success)
    },
    [refresh],
  )

  const setNotes = useCallback(
    async (customerId: string, notes: string) => {
      const res = await fetch('/api/inbox/customer', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customer_id: customerId, notes }),
      })
      const json = await res.json()
      return Boolean(json.success)
    },
    [],
  )

  const setPriority = useCallback(
    async (conversationId: string, priority: Priority) => {
      const res = await fetch('/api/inbox/priority', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversation_id: conversationId, priority }),
      })
      const json = await res.json()
      if (json.success) await refresh()
      return Boolean(json.success)
    },
    [refresh],
  )

  const toggleBot = useCallback(
    async (conversationId: string, paused: boolean) => {
      const res = await fetch('/api/inbox/toggle-bot', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ conversation_id: conversationId, paused }),
      })
      const json = await res.json()
      if (json.success) await refresh()
      return Boolean(json.success)
    },
    [refresh],
  )

  const deleteMessage = useCallback(
    async (messageId: string, mode: 'for_me' | 'for_all') => {
      const res = await fetch('/api/inbox/delete-message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message_id: messageId, mode }),
      })
      const json = await res.json()
      if (json.success) {
        // Remove from local state immediately
        setMessages((prev) => prev.filter((m) => m.id !== messageId))
      }
      return Boolean(json.success)
    },
    [],
  )

  const editMessage = useCallback(
    async (messageId: string, newContent: string) => {
      const res = await fetch('/api/inbox/edit-message', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message_id: messageId, new_content: newContent }),
      })
      const json = await res.json()
      if (json.success) {
        // Update local state immediately
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, content: newContent.trim(), editedAt: new Date().toISOString() }
              : m,
          ),
        )
      }
      return Boolean(json.success)
    },
    [],
  )

  const searchMessages = useCallback(
    async (query: string) => {
      const q = query.trim()
      if (!q) {
        setSearchHitIds(null)
        setSearchResults(null)
        return
      }
      try {
        const params = new URLSearchParams({ q, limit: '50' })
        const chId = channelRef.current
        if (chId) params.set('channel_id', chId)
        const res = await fetch(`/api/inbox/search?${params}`, { cache: 'no-store' })
        const json = await res.json()
        console.log('[search] response:', { ids: json.data?.length, convs: json.conversations?.length, success: json.success, error: json.error })
        if (json.success) {
          setSearchHitIds(json.data as string[])
          const searchConvs = (json.conversations as InboxConversation[]) ?? []
          setSearchResults(searchConvs)
          // Merge search results into main conversations so clicking them works
          if (searchConvs.length > 0) {
            setConversations((prev) => {
              const loadedIds = new Set(prev.map((c) => c.id))
              const newConvs = searchConvs.filter((c) => !loadedIds.has(c.id))
              return newConvs.length ? [...prev, ...newConvs] : prev
            })
          }
        }
      } catch {
        // non-fatal
      }
    },
    [],
  )

  const markRead = useCallback((conversationId: string) => {
    // Update local state immediately
    setConversations((prev) => prev.map((c) => c.id === conversationId ? { ...c, unread: false } : c))
    // Persist to DB (fire-and-forget)
    fetch('/api/inbox/mark-read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversation_id: conversationId }),
    }).catch(() => {})
  }, [])

  return {
    conversations,
    messages,
    stats,
    loading,
    usingMock,
    error,
    lastUpdated,
    selectedId,
    searchHitIds,
    searchResults,
    staffId,
    channelId,
    channels,
    hasMoreConversations,
    loadingMore,
    hasMoreMessages,
    loadingMoreMessages,
    setSelectedId,
    setStaffId,
    setChannelId,
    searchMessages,
    refresh,
    loadMoreConversations,
    loadMoreMessages,
    approve,
    takeOver,
    sendMessage,
    sendMedia,
    addTag,
    removeTag,
    setNotes,
    setPriority,
    toggleBot,
    deleteMessage,
    editMessage,
    markRead,
  }
}
