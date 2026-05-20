import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Lazy-initialised client. Returns a graceful no-op stub when env vars
// are missing so the UI can still render in "preview mode" — useful while
// the Hollywood Clinics backend is being set up.

let cached: SupabaseClient | null = null

export const isSupabaseConfigured: boolean = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
)

/**
 * Build a stub object that mimics enough of the Supabase client surface to keep
 * UI components from crashing when env vars are missing. All read queries resolve
 * to empty data, all realtime channels are inert, all writes resolve to errors
 * with a friendly message.
 */
function buildStubClient(): SupabaseClient {
  const notConfiguredError = {
    message: 'Supabase is not configured — set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.',
    name: 'NotConfigured',
  }

  // A "thenable" query builder that resolves to an empty result whatever you call.
  const queryBuilder: any = new Proxy(
    {
      then: (resolve: any) => resolve({ data: [], error: null, count: 0 }),
    },
    {
      get(target, prop) {
        if (prop === 'then') return (target as any).then
        // Any method call returns the same builder so chains like
        // .from().select().eq().order().limit() keep working.
        return () => queryBuilder
      },
    },
  )

  const channelStub: any = {
    on: () => channelStub,
    subscribe: () => channelStub,
    unsubscribe: () => Promise.resolve('ok'),
  }

  const stub = {
    from: () => queryBuilder,
    rpc: () => Promise.resolve({ data: null, error: notConfiguredError }),
    channel: () => channelStub,
    removeChannel: () => Promise.resolve('ok'),
    removeAllChannels: () => Promise.resolve('ok'),
    getChannels: () => [],
    auth: {
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
      getSession: () => Promise.resolve({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: () => Promise.resolve({ error: null }),
    },
    storage: {
      from: () => ({
        upload: () => Promise.resolve({ data: null, error: notConfiguredError }),
        download: () => Promise.resolve({ data: null, error: notConfiguredError }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
        remove: () => Promise.resolve({ data: null, error: notConfiguredError }),
        list: () => Promise.resolve({ data: [], error: null }),
      }),
    },
    functions: {
      invoke: () => Promise.resolve({ data: null, error: notConfiguredError }),
    },
  }
  return stub as unknown as SupabaseClient
}

function buildClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) {
    if (typeof window !== 'undefined') {
      // Helpful one-time browser warning
      // eslint-disable-next-line no-console
      console.warn(
        '[hollywood-dashboard] Supabase env vars missing — running in preview mode (no data).',
      )
    }
    return buildStubClient()
  }
  return createClient(url, key)
}

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_t, prop, receiver) {
    if (!cached) cached = buildClient()
    const value = Reflect.get(cached as object, prop, receiver)
    return typeof value === 'function' ? value.bind(cached) : value
  },
})
