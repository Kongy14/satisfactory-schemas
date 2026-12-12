import { useEffect, useMemo, useRef, useState } from 'react'
import { makeBackend, type RoomState, type Updates } from './backend'
import type { Presence } from '../model/types'

const ALPHA = 'abcdefghijkmnpqrstuvwxyz23456789'
export function randomId(n = 10): string {
  const a = new Uint32Array(n)
  crypto.getRandomValues(a)
  return Array.from(a, v => ALPHA[v % ALPHA.length]).join('')
}

export function roomFromUrl(): string {
  const h = new URLSearchParams(location.hash.slice(1))
  let r = h.get('partie')
  if (!r || r.length < 10) {
    r = randomId(12)
    h.set('partie', r)
    history.replaceState(null, '', '#' + h.toString())
  }
  return r
}

const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#f08c00', '#0c8599']

export function useIdentity() {
  const [name, setName] = useState(() => localStorage.getItem('me:name') || '')
  const id = useMemo(() => {
    let v = sessionStorage.getItem('me:id')
    if (!v) { v = randomId(8); sessionStorage.setItem('me:id', v) }
    return v
  }, [])
  const color = useMemo(() => {
    let c = localStorage.getItem('me:color')
    if (!c) { c = COLORS[Math.floor(Math.random() * COLORS.length)]; localStorage.setItem('me:color', c) }
    return c
  }, [])
  const save = (n: string) => { setName(n); localStorage.setItem('me:name', n) }
  return { id, name, color, setName: save }
}

export function useRoom(room: string) {
  const backend = useMemo(() => makeBackend(room), [room])
  const [state, setState] = useState<RoomState>({})
  const [loaded, setLoaded] = useState(false)
  const [online, setOnline] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const pending = useRef<Updates>({})
  const timer = useRef<number | null>(null)

  useEffect(() => backend.subscribe(
    s => { setState(applyLocal(s, pending.current)); setLoaded(true) },
    (on, err) => { setOnline(on); if (err) setError(err) },
  ), [backend])

  /** Applies locally at once, sends to the others (batched every 120 ms). */
  const update = (u: Updates) => {
    setState(prev => applyLocal(prev, u))
    Object.assign(pending.current, u)
    if (timer.current == null) {
      timer.current = window.setTimeout(() => {
        const batch = pending.current
        pending.current = {}
        timer.current = null
        backend.update(batch)
      }, 120)
    }
  }

  const setPresence = (id: string, p: Presence | null) => backend.setPresence(id, p)
  return { state, loaded, online, error, update, setPresence }
}

function applyLocal(prev: RoomState, u: Updates): RoomState {
  const next = structuredClone(prev) as Record<string, unknown>
  for (const [path, v] of Object.entries(u)) {
    const parts = path.split('/').filter(Boolean)
    let cur = next
    for (let i = 0; i < parts.length - 1; i++) {
      if (typeof cur[parts[i]] !== 'object' || cur[parts[i]] === null) cur[parts[i]] = {}
      cur = cur[parts[i]] as Record<string, unknown>
    }
    const last = parts[parts.length - 1]
    if (v === null || v === undefined) delete cur[last]
    else cur[last] = structuredClone(v)
  }
  return next as RoomState
}
