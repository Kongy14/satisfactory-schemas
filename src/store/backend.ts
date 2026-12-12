import { initializeApp } from 'firebase/app'
import { getDatabase, onDisconnect, onValue, ref, remove, set, update } from 'firebase/database'
import { firebaseConfig } from '../firebaseConfig'
import type { GameSettings } from '../data/game'
import type { Presence, Schema } from '../model/types'

export interface RoomState {
  settings?: GameSettings
  schemas?: Record<string, Schema>
  presence?: Record<string, Presence>
}

/** Paths are relative to the room, "a/b/c". A null value deletes. */
export type Updates = Record<string, unknown>

export interface Backend {
  subscribe(cb: (s: RoomState) => void, onStatus: (online: boolean, error?: string) => void): () => void
  update(u: Updates): void
  setPresence(id: string, p: Presence | null): void
}

function setPath(obj: Record<string, unknown>, path: string, value: unknown) {
  const parts = path.split('/').filter(Boolean)
  let cur = obj
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i]
    if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {}
    cur = cur[k] as Record<string, unknown>
  }
  const last = parts[parts.length - 1]
  if (value === null || value === undefined) delete cur[last]
  else cur[last] = value
}

/** Same room shared between tabs of one browser, saved in localStorage. */
export function localBackend(room: string): Backend {
  const key = 'room:' + room
  const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(key) : null
  let listeners: ((s: RoomState) => void)[] = []
  const read = (): RoomState => {
    try { return JSON.parse(localStorage.getItem(key) || '{}') } catch { return {} }
  }
  const emit = () => { const s = read(); listeners.forEach(l => l(s)) }
  chan?.addEventListener('message', emit)
  return {
    subscribe(cb, onStatus) {
      listeners.push(cb)
      onStatus(true)
      cb(read())
      return () => { listeners = listeners.filter(l => l !== cb) }
    },
    update(u) {
      const s = read() as Record<string, unknown>
      for (const [p, v] of Object.entries(u)) setPath(s, p, v)
      try { localStorage.setItem(key, JSON.stringify(s)) } catch { /* quota */ }
      emit()
      chan?.postMessage('changed')
    },
    setPresence() { /* single player */ },
  }
}

let app: ReturnType<typeof initializeApp> | null = null

export function firebaseBackend(room: string): Backend {
  app ??= initializeApp(firebaseConfig)
  const db = getDatabase(app)
  const root = ref(db, 'rooms/' + room)
  return {
    subscribe(cb, onStatus) {
      const off1 = onValue(root, snap => { cb((snap.val() as RoomState) ?? {}); onStatus(true) },
        err => onStatus(false, err.message))
      const off2 = onValue(ref(db, '.info/connected'), snap => onStatus(!!snap.val()))
      return () => { off1(); off2() }
    },
    update(u) {
      update(root, u).catch(err => console.error('Écriture refusée', err))
    },
    setPresence(id, p) {
      const r = ref(db, `rooms/${room}/presence/${id}`)
      if (p) {
        set(r, p).catch(() => {})
        onDisconnect(r).remove().catch(() => {})
      } else remove(r).catch(() => {})
    },
  }
}

export function makeBackend(room: string): Backend {
  if (new URLSearchParams(location.search).has('local')) return localBackend(room)
  return firebaseBackend(room)
}
