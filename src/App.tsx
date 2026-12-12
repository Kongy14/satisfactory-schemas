import {
  Background, Controls, MiniMap, ReactFlow, ReactFlowProvider,
  useReactFlow, type Connection, type EdgeChangeset, type NodeChangeset,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppCtx, type AddRequest, type Ctx } from './ctx'
import { DEFAULT_SETTINGS, GAME, fmt, itemName, recipeAvailable, type GameSettings, type Lang } from './data/game'
import { solve, summarize } from './model/solver'
import { computeLinks, key, outputName, sourcesFor } from './model/links'
import { oilLineExample } from './model/examples'
import type { SEdge, SNode, Schema } from './model/types'
import { randomId, roomFromUrl, useIdentity, useRoom } from './store/useRoom'
import { nodeTypes, type FNode } from './components/nodes'
import { edgeTypes, type FEdge } from './components/FlowEdge'
import { Picker, type Choice, type LinkOption, type PickRequest } from './components/Picker'
import { Overview, OverviewPanel } from './components/Overview'
import { ProduceModal } from './components/ProduceModal'
import { planToBoxes, type Plan, type Target } from './model/planner'
import { Inspector } from './components/Inspector'
import { SettingsModal } from './components/SettingsModal'

const ROOM = roomFromUrl()

interface Clip { nodes: SNode[]; edges: SEdge[]; from: string }
function readClip(): Clip | null {
  try {
    const c = JSON.parse(localStorage.getItem('clipboard') || 'null')
    return c && Array.isArray(c.nodes) ? c : null
  } catch { return null }
}

function normSettings(s?: Partial<GameSettings>): GameSettings {
  return { tier: s?.tier ?? DEFAULT_SETTINGS.tier, alts: s?.alts ?? {}, mam: s?.mam ?? {} }
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Main />
    </ReactFlowProvider>
  )
}

function Main() {
  const me = useIdentity()
  const { state, loaded, online, error, update, setPresence } = useRoom(ROOM)
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('lang') as Lang) || 'fr')
  const [cur, setCur] = useState<string | null>(() => localStorage.getItem('cur:' + ROOM))
  const [picker, setPicker] = useState<PickRequest | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [sel, setSel] = useState<{ nodes?: string[]; edge?: string }>({})
  const [clip, setClip] = useState<Clip | null>(() => readClip())
  const [editing, setEditing] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [overview, setOverview] = useState(false)
  const [produce, setProduce] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)
  const rf = useReactFlow()
  const canvasRef = useRef<HTMLDivElement>(null)

  const settings = normSettings(state.settings)
  const schemas = useMemo(() => Object.values(state.schemas ?? {})
    .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt)), [state.schemas])
  const schema: Schema | undefined = cur ? state.schemas?.[cur] : undefined
  const nodesRec = useMemo(() => schema?.nodes ?? {}, [schema])
  const edgesRec = useMemo(() => schema?.edges ?? {}, [schema])
  const selIds = useMemo(() => (sel.nodes ?? []).filter(id => nodesRec[id]), [sel.nodes, nodesRec])

  // first visit: shared settings and a first schema
  useEffect(() => {
    if (!loaded) return
    if (!state.settings) update({ settings: DEFAULT_SETTINGS })
    if (!schemas.length) {
      const id = randomId(8)
      update({ ['schemas/' + id]: { id, name: 'Mon premier schéma', createdAt: Date.now() } })
      setCur(id)
    } else if (!cur || !state.schemas?.[cur]) {
      setCur(schemas[0].id)
    }
  }, [loaded, schemas.length]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (cur) localStorage.setItem('cur:' + ROOM, cur); setSel({}) }, [cur])
  useEffect(() => { localStorage.setItem('lang', lang) }, [lang])

  // presence
  useEffect(() => {
    if (!me.name) return
    setPresence(me.id, { name: me.name, color: me.color, schema: cur ?? undefined, ts: Date.now() })
  }, [me.name, me.color, cur]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => setPresence(me.id, null), []) // eslint-disable-line react-hooks/exhaustive-deps
  const others = Object.entries(state.presence ?? {}).filter(([id]) => id !== me.id)

  const links = useMemo(() => computeLinks(state.schemas ?? {}), [state.schemas])
  const sol = useMemo(() => (cur && links.sols[cur]) || solve(nodesRec, edgesRec), [links, cur, nodesRec, edgesRec])
  const summary = useMemo(() => summarize(nodesRec, sol), [nodesRec, sol])
  const linked = useMemo(() => {
    const s = new Set<string>()
    for (const e of Object.values(edgesRec)) { s.add(`${e.source}:${e.item}:out`); s.add(`${e.target}:${e.item}:in`) }
    return s
  }, [edgesRec])

  const base = cur ? `schemas/${cur}` : ''

  // ---- React Flow state (keeps measured sizes and selection locally)
  const [rfNodes, setRfNodes] = useState<FNode[]>([])
  const [rfEdges, setRfEdges] = useState<FEdge[]>([])
  useEffect(() => {
    setRfNodes(prev => {
      const old = new Map(prev.map(n => [n.id, n]))
      return Object.values(nodesRec).map(n => {
        const o = old.get(n.id)
        const position = o?.dragging ? o.position : { x: n.x, y: n.y }
        return { ...(o ?? {}), id: n.id, type: 'n_' + n.kind, position, data: { id: n.id } } as FNode
      })
    })
  }, [nodesRec])
  useEffect(() => {
    setRfEdges(prev => {
      const old = new Map(prev.map(e => [e.id, e]))
      return Object.values(edgesRec).map(e => ({
        ...(old.get(e.id) ?? {}), id: e.id, source: e.source, target: e.target, type: 'flow',
        sourceHandle: 'out:' + e.item,
        targetHandle: nodesRec[e.target]?.kind === 'output' ? 'in:any' : 'in:' + e.item,
        data: { item: e.item, fixed: e.fixed ?? null },
      }) as FEdge)
    })
  }, [edgesRec, nodesRec])

  const removeNodes = useCallback((ids: string[]) => {
    const u: Record<string, unknown> = {}
    for (const id of ids) u[`${base}/nodes/${id}`] = null
    for (const e of Object.values(edgesRec)) if (ids.includes(e.source) || ids.includes(e.target)) u[`${base}/edges/${e.id}`] = null
    update(u)
    setSel({})
  }, [base, edgesRec, update])
  const removeEdges = useCallback((ids: string[]) => {
    const u: Record<string, unknown> = {}
    for (const id of ids) u[`${base}/edges/${id}`] = null
    update(u)
    setSel({})
  }, [base, update])

  const onNodesChange = useCallback((cs: NodeChangeset<FNode>) => {
    setRfNodes(ns => cs.applyTo(ns))
    const changes = cs.toArray()
    const u: Record<string, unknown> = {}
    for (const c of changes) {
      if (c.type === 'position' && c.position) {
        u[`${base}/nodes/${c.id}/x`] = Math.round(c.position.x)
        u[`${base}/nodes/${c.id}/y`] = Math.round(c.position.y)
      }
    }
    if (Object.keys(u).length) update(u)
    const removed = changes.filter(c => c.type === 'remove').map(c => c.id)
    if (removed.length) removeNodes(removed)
  }, [base, update, removeNodes])

  const onEdgesChange = useCallback((cs: EdgeChangeset<FEdge>) => {
    setRfEdges(es => cs.applyTo(es))
    const changes = cs.toArray()
    const removed = changes.filter(c => c.type === 'remove').map(c => c.id)
    if (removed.length) removeEdges(removed)
  }, [removeEdges])

  const itemOf = (c: Connection | FEdge) => {
    const sh = c.sourceHandle ?? ''
    const th = c.targetHandle ?? ''
    if (!sh.startsWith('out:') || !th.startsWith('in:')) return null
    const item = sh.slice(4)
    const t = th.slice(3)
    return t === 'any' || t === item ? item : null
  }
  const isValidConnection = useCallback((c: Connection | FEdge) => c.source !== c.target && itemOf(c) !== null, [])
  const onConnect = useCallback((c: Connection) => {
    const item = itemOf(c)
    if (!item || !cur) return
    const dup = Object.values(edgesRec).some(e => e.source === c.source && e.target === c.target && e.item === item)
    if (dup) return
    const id = randomId(8)
    update({ [`${base}/edges/${id}`]: { id, source: c.source, target: c.target, item } satisfies SEdge })
  }, [base, cur, edgesRec, update])

  const patchNode = (id: string, p: Partial<SNode>) => {
    const u: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(p)) u[`${base}/nodes/${id}/${k}`] = v === undefined ? null : v
    const old = nodesRec[id]
    if (p.item && old?.kind === 'input' && p.item !== old.item) {
      for (const e of Object.values(edgesRec)) if (e.source === id && e.item !== p.item) u[`${base}/edges/${e.id}`] = null
    }
    update(u)
  }
  const patchEdge = (id: string, p: Partial<SEdge>) => {
    const u: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(p)) u[`${base}/edges/${id}/${k}`] = v === undefined ? null : v
    update(u)
  }

  // ---- adding boxes
  const requestAdd = useCallback((r: AddRequest) => setPicker(r), [])
  const centerPos = () => {
    const box = canvasRef.current?.getBoundingClientRect()
    if (!box) return { x: 0, y: 0 }
    return rf.screenToFlowPosition({ x: box.left + box.width / 2 - 150, y: box.top + box.height / 2 - 80 })
  }
  const onPick = (choice: Choice) => {
    if (!cur || !picker) return
    if (picker.replace && choice.type === 'recipe') {
      const id = picker.replace
      const rec = GAME.recipes[choice.recipe]
      const u: Record<string, unknown> = { [`${base}/nodes/${id}/recipe`]: choice.recipe }
      for (const e of Object.values(edgesRec)) {
        if (e.target === id && !rec.in.some(x => x[0] === e.item)) u[`${base}/edges/${e.id}`] = null
        if (e.source === id && !rec.out.some(x => x[0] === e.item)) u[`${base}/edges/${e.id}`] = null
      }
      update(u)
      setPicker(null)
      return
    }
    const id = randomId(8)
    let pos = centerPos()
    const from = picker.from ? nodesRec[picker.from] : undefined
    if (from) {
      const siblings = Object.values(edgesRec).filter(e => picker.dir === 'out' ? e.source === from.id : e.target === from.id).length
      pos = { x: from.x + (picker.dir === 'out' ? 620 : -620), y: from.y + siblings * 140 }
    }
    let n: SNode
    switch (choice.type) {
      case 'recipe': n = { id, kind: 'machine', recipe: choice.recipe, mode: 'auto', count: 1, clock: 100, x: pos.x, y: pos.y }; break
      case 'source': n = { id, kind: 'source', building: choice.building, item: choice.item, purity: 'normal', count: 1, clock: 100, x: pos.x, y: pos.y }; break
      case 'input': {
        n = { id, kind: 'input', item: choice.item, rate: 60, x: pos.x, y: pos.y }
        if (choice.link) {
          n.link = choice.link
          // by default, take what the machine behind needs, within what is still free
          const free = links.outputs[key(choice.link.schema, choice.link.node)]?.find(x => x.item === choice.item)
          const left = free ? free.got - free.asked : 0
          const need = from && picker.dir === 'in' ? fullNeed(from, choice.item) : undefined
          const want = need && need > 0 ? need : left
          n.rate = Math.max(0, Math.round(Math.min(want, Math.max(left, 0)) * 1000) / 1000)
        }
        break
      }
      case 'generator': n = { id, kind: 'generator', building: choice.building, item: choice.item, mode: 'auto', count: 1, clock: 100, x: pos.x, y: pos.y }; break
      case 'output': n = { id, kind: 'output', label: '', x: pos.x, y: pos.y }; break
    }
    const u: Record<string, unknown> = { [`${base}/nodes/${id}`]: n }
    if (from && picker.item) {
      const eid = randomId(8)
      const e: SEdge = picker.dir === 'out'
        ? { id: eid, source: from.id, target: id, item: picker.item }
        : { id: eid, source: id, target: from.id, item: picker.item }
      u[`${base}/edges/${eid}`] = e
    }
    update(u)
    setPicker(null)
    setSel({ nodes: [id] })
  }

  /** What a box needs of `item` to run fully: all its machines (fixed count) or what its other inputs allow (auto). */
  const fullNeed = (n: SNode, item: string): number | undefined => {
    if (n.kind !== 'machine' || !n.recipe) return undefined
    const rec = GAME.recipes[n.recipe]
    const per = rec?.in.find(x => x[0] === item)?.[1]
    if (!rec || !per) return undefined
    if (n.mode === 'manual') return per * Math.max(0, n.count ?? 1) * Math.max(0, n.clock ?? 100) / 100
    const r = sol.nodes[n.id]
    let f = Infinity
    for (const [it, p] of rec.in) {
      if (it === item || p <= 0) continue
      const got = r?.ins.find(i => i.item === it)?.got ?? 0
      if (got > 0) f = Math.min(f, got / p)
    }
    return isFinite(f) ? f * per : undefined
  }

  // ---- schemas
  const newSchema = () => {
    const id = randomId(8)
    update({ ['schemas/' + id]: { id, name: 'Nouveau schéma', createdAt: Date.now() } })
    setCur(id)
    setEditing(id)
  }
  const duplicate = (s: Schema) => {
    const id = randomId(8)
    const map = new Map<string, string>()
    const nodes: Record<string, SNode> = {}
    for (const n of Object.values(s.nodes ?? {})) { const nid = randomId(8); map.set(n.id, nid); nodes[nid] = { ...n, id: nid } }
    const edges: Record<string, SEdge> = {}
    for (const e of Object.values(s.edges ?? {})) {
      const eid = randomId(8)
      if (map.has(e.source) && map.has(e.target)) edges[eid] = { ...e, id: eid, source: map.get(e.source)!, target: map.get(e.target)! }
    }
    update({ ['schemas/' + id]: { id, name: s.name + ' (copie)', createdAt: Date.now(), nodes, edges } })
    setCur(id)
  }
  const del = (s: Schema) => {
    const fed = [...new Set(links.flows.filter(f => f.from === s.id && f.to !== s.id).map(f => state.schemas?.[f.to]?.name).filter(Boolean))]
    const warn = fed.length ? `\n\nAttention : ${fed.join(', ')} ${fed.length > 1 ? 'prennent' : 'prend'} des produits dans ce schéma. Leurs arrivées afficheront « lien cassé ».` : ''
    if (!confirm(`Supprimer « ${s.name} » pour toi et ton ami ?${warn}`)) return
    update({ ['schemas/' + s.id]: null })
    if (cur === s.id) setCur(schemas.find(x => x.id !== s.id)?.id ?? null)
  }

  // ---- copy / paste (kept in localStorage: works between schemas and tabs)
  const copySelection = useCallback(() => {
    const ids = new Set(selIds)
    if (!ids.size) return
    const c: Clip = {
      nodes: [...ids].map(id => nodesRec[id]),
      edges: Object.values(edgesRec).filter(e => ids.has(e.source) && ids.has(e.target)),
      from: cur ?? '',
    }
    try { localStorage.setItem('clipboard', JSON.stringify(c)) } catch { /* quota */ }
    setClip(c)
  }, [selIds, nodesRec, edgesRec, cur])

  const paste = useCallback(() => {
    const c = readClip() ?? clip
    if (!c || !c.nodes.length || !cur) return
    const minX = Math.min(...c.nodes.map(n => n.x))
    const minY = Math.min(...c.nodes.map(n => n.y))
    const at = c.from === cur ? { x: minX + 80, y: minY + 80 } : centerPos()
    const map = new Map<string, string>()
    const u: Record<string, unknown> = {}
    for (const n of c.nodes) {
      const id = randomId(8)
      map.set(n.id, id)
      u[`${base}/nodes/${id}`] = { ...n, id, x: Math.round(at.x + n.x - minX), y: Math.round(at.y + n.y - minY) }
    }
    for (const e of c.edges) {
      const id = randomId(8)
      u[`${base}/edges/${id}`] = { ...e, id, source: map.get(e.source), target: map.get(e.target) }
    }
    update(u)
    // next paste of the same copy lands a bit further
    const moved: Clip = { ...c, from: cur, nodes: c.nodes.map(n => ({ ...n, x: n.x + 80, y: n.y + 80 })) }
    try { localStorage.setItem('clipboard', JSON.stringify(moved)) } catch { /* quota */ }
    setClip(moved)
    setSel({ nodes: [...map.values()] })
  }, [clip, cur, base, update]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable]')) return
      if (!(e.ctrlKey || e.metaKey) || e.altKey || overview) return
      const k = e.key.toLowerCase()
      if (k === 'c' && selIds.length) { e.preventDefault(); copySelection() }
      if (k === 'v') { e.preventDefault(); paste() }
    }
    const onStorage = (e: StorageEvent) => { if (e.key === 'clipboard') setClip(readClip()) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('storage', onStorage)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('storage', onStorage) }
  }, [selIds, copySelection, paste, overview])

  const loadExample = () => {
    if (!cur) return
    const ex = oilLineExample(() => randomId(8))
    const u: Record<string, unknown> = { [`${base}/nodes`]: ex.nodes, [`${base}/edges`]: ex.edges }
    for (const a of ex.alts) u['settings/alts/' + a] = true
    if (settings.tier < 5) u['settings/tier'] = 5
    update(u)
    setTimeout(() => rf.fitView({ padding: 0.15 }), 150)
  }

  const goTo = useCallback((schema: string, node?: string) => {
    if (!state.schemas?.[schema]) return
    setOverview(false)
    setCur(schema)
    setFocus(node ?? null)
  }, [state.schemas])
  // centre the view on the box we came for, once the schema is drawn
  useEffect(() => {
    if (!focus || !rfNodes.some(n => n.id === focus)) return
    const t = setTimeout(() => {
      rf.fitView({ nodes: [{ id: focus }], maxZoom: 1, padding: 0.6, duration: 300 })
      setRfNodes(ns => ns.map(n => ({ ...n, selected: n.id === focus })))
      setSel({ nodes: [focus] })
      setFocus(null)
    }, 350)
    return () => clearTimeout(t)
  }, [focus, rfNodes, rf])

  const moveInOverview = useCallback((id: string, x: number, y: number) => {
    update({ [`schemas/${id}/ox`]: x, [`schemas/${id}/oy`]: y })
  }, [update])

  const linkOptions = useMemo<LinkOption[]>(() => sourcesFor(links, state.schemas ?? {}, undefined, cur).map(l => ({
    ...l,
    schemaName: state.schemas?.[l.schema]?.name ?? '?',
    nodeName: outputName(state.schemas?.[l.schema]?.nodes?.[l.node], state.schemas?.[l.schema]),
  })), [links, state.schemas, cur])

  const createFromPlan = (p: Plan, targets: Target[], lnk: Record<string, { schema: string; node: string }>, where: 'here' | 'new') => {
    const wanted = targets.filter(t => t.rate > 0)
    const title = wanted.map(t => `${itemName(t.item, lang)} ${fmt(t.rate)}/min`).join(' + ')
    if (where === 'new' || !cur) {
      const id = randomId(8)
      const b = planToBoxes(p, wanted, () => randomId(8), { x: 0, y: 0 }, lnk, wanted.length === 1 ? itemName(wanted[0].item, lang) : 'Production')
      update({ ['schemas/' + id]: { id, name: title, createdAt: Date.now(), nodes: b.nodes, edges: b.edges } })
      setOverview(false)
      setCur(id)
    } else {
      // a box cannot take from its own schema through a link: keep it as a plain Arrivée
      for (const [it, l] of Object.entries(lnk)) if (l.schema === cur) delete lnk[it]
      const ns = Object.values(nodesRec)
      const origin = ns.length ? { x: Math.min(...ns.map(n => n.x)), y: Math.max(...ns.map(n => n.y)) + 400 } : { x: 0, y: 0 }
      const b = planToBoxes(p, wanted, () => randomId(8), origin, lnk, wanted.length === 1 ? itemName(wanted[0].item, lang) : 'Production')
      const u: Record<string, unknown> = {}
      for (const n of Object.values(b.nodes)) u[`${base}/nodes/${n.id}`] = n
      for (const e of Object.values(b.edges)) u[`${base}/edges/${e.id}`] = e
      update(u)
      setOverview(false)
      setTimeout(() => rf.fitView({ nodes: Object.keys(b.nodes).map(id => ({ id })), padding: 0.15, duration: 300 }), 300)
    }
    setProduce(false)
  }
  const produceSources = useCallback((item: string) => sourcesFor(links, state.schemas ?? {}, item, null).map(l => ({
    ...l,
    schemaName: state.schemas?.[l.schema]?.name ?? '?',
    nodeName: outputName(state.schemas?.[l.schema]?.nodes?.[l.node], state.schemas?.[l.schema]),
  })), [links, state.schemas])

  const share = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2000) }
    catch { prompt('Copie ce lien et envoie-le à ton ami :', location.href) }
  }

  // drop alternate recipes that are no longer ticked: show a warning on the box
  const unavailable = Object.values(nodesRec).filter(n => n.kind === 'machine' && n.recipe && !recipeAvailable(n.recipe, settings)).length

  const ctx: Ctx = { lang, settings, sol, nodes: nodesRec, linked, requestAdd, cur, schemas: state.schemas ?? {}, links, goTo }
  const selNode = selIds.length === 1 ? nodesRec[selIds[0]] : undefined
  const selEdge = sel.edge ? edgesRec[sel.edge] : undefined

  return (
    <AppCtx.Provider value={ctx}>
      <div className="app">
        <header className="top">
          <div className="brand">Schémas<span>Satisfactory</span></div>
          <label className="tier">
            Étape
            <select value={settings.tier} onChange={e => update({ 'settings/tier': Number(e.target.value) })}>
              {Array.from({ length: 10 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </label>
          <button onClick={() => setShowSettings(true)}>Recettes débloquées</button>
          <div className="spacer" />
          <div className="people">
            {others.map(([id, p]) => (
              <span key={id} className="who" style={{ background: p.color }} title={`${p.name}${p.schema && state.schemas?.[p.schema] ? ' · ' + state.schemas[p.schema].name : ''}`}>
                {p.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
            <span className={'dot ' + (online ? 'on' : 'off')} title={online ? 'Connecté' : 'Hors ligne'} />
          </div>
          <input className="me" placeholder="Ton pseudo" value={me.name} onChange={e => me.setName(e.target.value)} style={{ borderColor: me.color }} />
          <select className="lang" value={lang} onChange={e => setLang(e.target.value as Lang)} title="Langue des noms d'objets">
            <option value="fr">FR</option><option value="en">EN</option>
          </select>
          <button className="primary" onClick={share}>{copied ? 'Lien copié !' : 'Inviter mon ami'}</button>
        </header>

        <aside className="side">
          <div className="side-head">
            <h2>Schémas</h2>
            <button className="small" onClick={newSchema}>+ Nouveau</button>
          </div>
          <button className={'wide ov-btn ' + (overview ? 'on' : '')} onClick={() => setOverview(o => !o)}>
            {overview ? '← Retour au schéma' : `Vue d'ensemble${links.flows.length ? ` · ${links.flows.length} lien${links.flows.length > 1 ? 's' : ''}` : ''}`}
          </button>
          <ul className="schemas">
            {schemas.map(s => {
              const here = others.filter(([, p]) => p.schema === s.id)
              return (
                <li key={s.id} className={s.id === cur && !overview ? 'on' : ''} onClick={() => { setCur(s.id); setOverview(false) }}>
                  {editing === s.id ? (
                    <input autoFocus defaultValue={s.name} onBlur={e => { update({ [`schemas/${s.id}/name`]: e.target.value || 'Sans nom' }); setEditing(null) }}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
                  ) : (
                    <span className="sname" onDoubleClick={() => setEditing(s.id)} title="Double-clic pour renommer">{s.name}</span>
                  )}
                  {here.map(([id, p]) => <span key={id} className="mini-who" style={{ background: p.color }} title={p.name} />)}
                  <span className="sactions">
                    <button className="ghost small" title="Renommer" onClick={e => { e.stopPropagation(); setEditing(s.id) }}>✎</button>
                    <button className="ghost small" title="Dupliquer" onClick={e => { e.stopPropagation(); duplicate(s) }}>⧉</button>
                    <button className="ghost small" title="Supprimer" onClick={e => { e.stopPropagation(); del(s) }}>✕</button>
                  </span>
                </li>
              )
            })}
          </ul>
          <button className="primary wide" onClick={() => setProduce(true)}>Je veux produire…</button>
          <button className="wide" onClick={() => setPicker({})} disabled={!cur || overview}>+ Ajouter une case</button>
          {clip && clip.nodes.length > 0 && (
            <button className="wide" onClick={paste} title="Ctrl+V">Coller {clip.nodes.length} case{clip.nodes.length > 1 ? 's' : ''}</button>
          )}
          <p className="hint">« Je veux produire… » calcule toute la chaîne à partir du produit voulu. Sinon, commence par une ressource puis utilise les « + » sur les cases pour enchaîner les machines.</p>
          <p className="hint">Tirer d'une sortie vers une entrée crée aussi un lien. Suppr efface la case ou le lien sélectionné.</p>
          <p className="hint">Pour prendre un produit fabriqué dans un autre schéma : ajoute une Arrivée et choisis « D'un autre schéma ».</p>
          <p className="hint">Ctrl+C / Ctrl+V copie et colle des cases, aussi d'un schéma à l'autre. Maj+clic ou Maj+glisser pour en sélectionner plusieurs.</p>
          {error && <p className="bad-text">Connexion à la base refusée : {error}</p>}
          <p className="credits">{GAME.source}</p>
        </aside>

        <main className="canvas" ref={canvasRef}>
          {overview && (
            <Overview lang={lang} schemas={schemas} byId={state.schemas ?? {}} links={links}
              open={id => goTo(id)} move={moveInOverview} />
          )}
          {!overview && unavailable > 0 && <div className="banner">{unavailable} case(s) utilisent une recette non débloquée avec les réglages actuels.</div>}
          {cur && !overview && (
            <ReactFlow
              key={cur}
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              isValidConnection={isValidConnection}
              onSelectionChange={({ nodes, edges }) => setSel({ nodes: nodes.map(n => n.id), edge: nodes.length ? undefined : edges[0]?.id })}
              onPaneClick={() => setSel({})}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
              minZoom={0.1}
              deleteKeyCode={['Delete', 'Backspace']}
              multiSelectionKeyCode={['Shift', 'Control', 'Meta']}
              selectionKeyCode="Shift"
              proOptions={{ hideAttribution: true }}
            >
              <Background gap={24} color="#2b2f36" />
              <Controls showInteractive={false} />
              <MiniMap pannable zoomable nodeColor="#fa9549" maskColor="rgba(10,12,15,0.7)" />
            </ReactFlow>
          )}
          {cur && !overview && Object.keys(nodesRec).length === 0 && (
            <div className="empty-state">
              <p>Schéma vide.</p>
              <button className="primary" onClick={() => setPicker({})}>+ Ajouter une ressource ou une machine</button>
              <button onClick={() => setProduce(true)}>Je veux produire… (calcule la chaîne à partir du produit voulu)</button>
              <button onClick={loadExample}>Charger l'exemple : ligne de pétrole (étape 5+)</button>
            </div>
          )}
        </main>

        <aside className="right">
          {overview ? <OverviewPanel lang={lang} schemas={state.schemas ?? {}} links={links} open={goTo} /> : <Inspector lang={lang} settings={settings} sol={sol} summary={summary} node={selNode} edge={selEdge}
            patchNode={patchNode} patchEdge={patchEdge}
            multi={selIds.length > 1 ? selIds.length : 0}
            copy={copySelection}
            remove={() => { if (selIds.length) removeNodes(selIds); else if (selEdge) removeEdges([selEdge.id]) }}
            changeRecipe={id => {
              const n = nodesRec[id]
              const main = n.recipe ? GAME.recipes[n.recipe].out[0][0] : undefined
              setPicker({ item: main, dir: 'in', replace: id })
            }} />}
        </aside>

        {picker && <Picker req={picker} settings={settings} lang={lang} onPick={onPick} onClose={() => setPicker(null)} linkOptions={linkOptions} />}
        {produce && <ProduceModal settings={settings} lang={lang} sources={produceSources} onCreate={createFromPlan} onClose={() => setProduce(false)} />}
        {showSettings && <SettingsModal settings={settings} lang={lang} onChange={(p, v) => update({ [p]: v })} onClose={() => setShowSettings(false)} />}
      </div>
    </AppCtx.Provider>
  )
}
