import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Permissive client type so we can return either a real Supabase client or
// a no-op stub from the same function without forcing strict schema types
// onto every API route call site.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>

const notConfiguredError = {
  message: 'Supabase env vars missing — running in preview mode.',
  name: 'NotConfigured',
}

// Stub that mimics enough of the supabase client surface that the inbox /
// campaigns / appointments API routes return empty data instead of 500ing.
function makeStubServerClient(): AnyClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const queryBuilder: any = new Proxy(
    {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      then: (resolve: any) => resolve({ data: [], error: null, count: 0 }),
    },
    {
      get(target, prop) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (prop === 'then') return (target as any).then
        return () => queryBuilder
      },
    },
  )

  const stub = {
    from: () => queryBuilder,
    rpc: () => Promise.resolve({ data: null, error: notConfiguredError }),
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => Promise.resolve('ok'),
    auth: {
      getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    },
    storage: {
      from: () => ({
        upload: () => Promise.resolve({ data: null, error: notConfiguredError }),
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
      }),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    schema: () => stub as any,
  }
  return stub as unknown as AnyClient
}

let warned = false
function warnOnce() {
  if (!warned) {
    warned = true
    // eslint-disable-next-line no-console
    console.warn('[hollywood-dashboard] Supabase server env vars missing — API routes returning empty data (preview mode).')
  }
}

function createChatClient(): AnyClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    warnOnce()
    return makeStubServerClient()
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'chat' as never },
  }) as AnyClient
}

let cached: AnyClient | null = null

export function getChatServerClient(): AnyClient {
  if (!cached) cached = createChatClient()
  return cached
}

function createPublicClient(): AnyClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    warnOnce()
    return makeStubServerClient()
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'public' },
  }) as AnyClient
}

let cachedPublic: AnyClient | null = null

export function getPublicServerClient(): AnyClient {
  if (!cachedPublic) cachedPublic = createPublicClient()
  return cachedPublic
}
