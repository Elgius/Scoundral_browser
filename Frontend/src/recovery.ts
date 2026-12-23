export type Recovery = {
  phase: 'offline' | 'waiting' | 'limited' | 'syncing'
  until: number
  move: boolean
  retry?: () => void
}

const listeners = new Set<() => void>()
const requests = new Map<symbol, Recovery>()
export const currentRecovery = () => requests.values().next().value
export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function publish(key: symbol, state?: Recovery) {
  if (state) requests.set(key, state)
  else requests.delete(key)
  listeners.forEach(listener => listener())
}

// Storage can be disabled in private windows. In-flight retries still work.
export function read(key: string) {
  try { return sessionStorage.getItem(key) } catch { return null }
}
export function write(key: string, value?: string) {
  try {
    if (value === undefined) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch { /* The current request retains its command in memory. */ }
}

export function retryDelay(attempt: number) {
  return Math.min(30000, 1000 * 2 ** attempt + Math.floor(Math.random() * 250))
}

export function retryAfter(header: string | null) {
  if (!header) return 60000
  const ms = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now()
  return Number.isFinite(ms) ? Math.max(1000, ms) : 60000
}

const cooldown = 'scoudral:retryAfter'
function wait(key: symbol, state: Recovery, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    function resume() {
      clearTimeout(timer)
      globalThis.removeEventListener?.('online', resume)
      signal?.removeEventListener('abort', resume)
      if (signal?.aborted) reject(signal.reason)
      else resolve()
    }
    const timer = setTimeout(resume, Math.max(0, state.until - Date.now()))
    signal?.addEventListener('abort', resume, { once: true })
    if (state.phase !== 'limited') {
      state.retry = resume
      globalThis.addEventListener?.('online', resume, { once: true })
    }
    publish(key, state)
  })
}

export class GameError extends Error {
  game?: import('./api').Game
  constructor(message: string, game?: import('./api').Game) {
    super(message)
    this.game = game
  }
}

export async function recover(url: string, body?: object, signal?: AbortSignal) {
  const key = Symbol()
  const move = url.endsWith('/actions')
  let attempt = 0
  let until = Number(read(cooldown))
  try {
    for (;;) {
      signal?.throwIfAborted()
      if (until > Date.now()) {
        await wait(key, { phase: 'limited', until, move }, signal)
        continue
      }
      if (until && Number(read(cooldown)) <= Date.now()) write(cooldown)
      if (attempt || until) publish(key, { phase: 'syncing', until: 0, move })
      until = 0
      const controller = new AbortController()
      const offline = () => controller.abort()
      globalThis.addEventListener?.('offline', offline)
      try {
        const response = await fetch(url, {
          keepalive: url === '/api/games/tutorial/actions',
          method: body ? 'POST' : 'GET',
          headers: body ? { 'Content-Type': 'application/json' } : {},
          body: body && JSON.stringify(body),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000), ...(signal ? [signal] : [])]),
        })
        if (response.status === 429) {
          until = Date.now() + retryAfter(response.headers.get('Retry-After'))
          write(cooldown, String(until))
          continue
        }
        if (response.status >= 500 || response.status === 408) throw new Error('Temporary failure')
        if (!response.ok) {
          const error = await response.json().catch(() => ({}))
          throw new GameError(error.error ?? 'INVALID_REQUEST', error.game)
        }
        if (response.status === 204) return null
        return await response.json()
      } catch (error) {
        if (error instanceof GameError || signal?.aborted) throw error
      } finally {
        globalThis.removeEventListener?.('offline', offline)
      }
      await wait(key, {
        phase: globalThis.navigator?.onLine === false ? 'offline' : 'waiting',
        until: Date.now() + retryDelay(attempt++), move,
      }, signal)
    }
  } finally {
    publish(key)
  }
}
