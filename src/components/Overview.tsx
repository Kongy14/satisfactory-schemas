import {
  Background, BaseEdge, Controls, EdgeLabelRenderer, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider,
  getBezierPath, type Edge, type EdgeProps, type Node, type NodeChangeset, type NodeProps,
} from '@xyflow/react'
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { fmt, itemIcon, itemName, type Lang } from '../data/game'
import type { Links } from '../model/links'
import type { Schema } from '../model/types'
import { Icon } from './Icon'

interface OCtx { lang: Lang; schemas: Record<string, Schema>; links: Links; open: (id: string) => void }
const OverviewCtx = createContext<OCtx | null>(null)
const useO = () => useContext(OverviewCtx)!

type ONode = Node<{ id: string }>
type OEdge = Edge<{ item: string; rate: number; short: boolean; offset: number }>

function Items({ title, data, lang, cls }: { title: string; data: Record<string, number>; lang: Lang; cls?: string }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1])
  if (!rows.length) return null
  return (
    <div className={'ov-block ' + (cls ?? '')}>
      <h4>{title}</h4>
      {rows.slice(0, 6).map(([it, v]) => (
        <div key={it} className="ov-row"><Icon src={itemIcon(it)} label={itemName(it, lang)} size={18} /><span>{itemName(it, lang)}</span><strong>{fmt(v)}</strong></div>
      ))}
      {rows.length > 6 && <div className="ov-more">+ {rows.length - 6} autres</div>}
    </div>
  )
}

const SchemaCard = memo(function SchemaCard({ data, selected }: NodeProps<ONode>) {
  const { lang, schemas, links, open } = useO()
  const s = schemas[data.id]
  const sum = links.sums[data.id]
  if (!s || !sum) return null
  const net = sum.gen - sum.power
  const boxes = Object.keys(s.nodes ?? {}).length
  const problems = Object.keys(sum.loose).length + Object.keys(sum.short).length + sum.unbounded
  const shortLinks = Object.entries(links.inputs).filter(([k, v]) => k.startsWith(s.id + ':') && v.kind !== 'ok').length
  const buildings = Object.values(sum.buildings).reduce((a, b) => a + b, 0)
  return (
    <div className={'ov-card ' + (selected ? 'sel' : '')} onDoubleClick={() => open(s.id)}>
      <Handle type="target" position={Position.Left} className="ov-h" isConnectable={false} />
      <Handle type="source" position={Position.Right} className="ov-h" isConnectable={false} />
      <div className="ov-head">
        <strong>{s.name}</strong>
        <button className="small nodrag" onClick={() => open(s.id)}>Ouvrir</button>
      </div>
      <div className="ov-stats">
        <span>{boxes} case{boxes > 1 ? 's' : ''} · {buildings} bâtiment{buildings > 1 ? 's' : ''}</span>
        <span className={net >= 0 ? 'pos' : 'neg'}>{net >= 0 ? '+' : ''}{fmt(net, 0)} MW</span>
      </div>
      <Items title="Entre (/min)" data={sum.inputs} lang={lang} />
      <Items title="Sort (/min)" data={sum.outputs} lang={lang} cls="good" />
      {(problems > 0 || shortLinks > 0) && (
        <div className="ov-warn">
          {problems > 0 && <div>{problems} point{problems > 1 ? 's' : ''} à régler dans le schéma</div>}
          {shortLinks > 0 && <div>{shortLinks} arrivée{shortLinks > 1 ? 's' : ''} non couverte{shortLinks > 1 ? 's' : ''}</div>}
        </div>
      )}
    </div>
  )
})

const LinkEdge = memo(function LinkEdge(p: EdgeProps<OEdge>) {
  const { lang } = useO()
  const d = p.data!
  const [path, lx, ly] = getBezierPath({
    sourceX: p.sourceX, sourceY: p.sourceY + d.offset, targetX: p.targetX, targetY: p.targetY + d.offset,
    sourcePosition: p.sourcePosition, targetPosition: p.targetPosition,
  })
  const cls = 'flow solid ov-link ' + (d.short ? 'over' : '')
  return (
    <>
      <BaseEdge id={p.id} path={path} className={cls} markerEnd={p.markerEnd} />
      <EdgeLabelRenderer>
        <div className={'edge-label ' + cls} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          title={d.short ? 'La sortie source ne produit pas assez' : ''}>
          <Icon src={itemIcon(d.item)} label={itemName(d.item, lang)} size={18} />
          <span className="tp">{itemName(d.item, lang)}</span>
          <strong>{fmt(d.rate)}/min</strong>
        </div>
      </EdgeLabelRenderer>
    </>
  )
})

const nodeTypes = { schema: SchemaCard }
const edgeTypes = { link: LinkEdge }

export function Overview(p: {
  lang: Lang; schemas: Schema[]; byId: Record<string, Schema>; links: Links
  open: (id: string) => void; move: (id: string, x: number, y: number) => void
}) {
  return (
    <ReactFlowProvider>
      <OverviewInner {...p} />
    </ReactFlowProvider>
  )
}

function OverviewInner({ lang, schemas, byId, links, open, move }: {
  lang: Lang; schemas: Schema[]; byId: Record<string, Schema>; links: Links
  open: (id: string) => void; move: (id: string, x: number, y: number) => void
}) {
  const place = useCallback((s: Schema, i: number) => (
    s.ox != null && s.oy != null ? { x: s.ox, y: s.oy } : { x: (i % 3) * 460, y: Math.floor(i / 3) * 420 }
  ), [])
  const [nodes, setNodes] = useState<ONode[]>([])
  useEffect(() => {
    setNodes(prev => {
      const old = new Map(prev.map(n => [n.id, n]))
      return schemas.map((s, i) => {
        const o = old.get(s.id)
        return { ...(o ?? {}), id: s.id, type: 'schema', position: o?.dragging ? o.position : place(s, i), data: { id: s.id } } as ONode
      })
    })
  }, [schemas, place])

  const edges = useMemo<OEdge[]>(() => {
    // several products between the same two schemas: spread them a little
    const count = new Map<string, number>()
    return links.flows.filter(f => byId[f.from] && byId[f.to]).map(f => {
      const pair = f.from + '>' + f.to
      const k = count.get(pair) ?? 0
      count.set(pair, k + 1)
      return {
        id: `${pair}>${f.item}`, source: f.from, target: f.to, type: 'link',
        markerEnd: { type: MarkerType.ArrowClosed, color: f.short ? '#ff6b6b' : '#8a93a3' },
        data: { item: f.item, rate: f.rate, short: f.short, offset: k * 18 },
      } as OEdge
    })
  }, [links.flows, byId])

  const onNodesChange = useCallback((cs: NodeChangeset<ONode>) => {
    setNodes(ns => cs.applyTo(ns))
    for (const c of cs.toArray()) {
      if (c.type === 'position' && c.position) move(c.id, Math.round(c.position.x), Math.round(c.position.y))
    }
  }, [move])

  return (
    <OverviewCtx.Provider value={{ lang, schemas: byId, links, open }}>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        nodesConnectable={false} deleteKeyCode={null}
        fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} minZoom={0.1}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={24} color="#2b2f36" />
        <Controls showInteractive={false} />
      </ReactFlow>
      {links.flows.length === 0 && (
        <div className="ov-help">
          Aucun lien entre schémas pour l'instant. Dans un schéma, ajoute une <strong>Arrivée</strong> et choisis
          « D'un autre schéma » pour prendre un produit à la <strong>Sortie</strong> d'un autre schéma.
        </div>
      )}
    </OverviewCtx.Provider>
  )
}

export function OverviewPanel({ lang, schemas, links, open }: {
  lang: Lang; schemas: Record<string, Schema>; links: Links; open: (schema: string, node?: string) => void
}) {
  let power = 0, gen = 0
  for (const id of Object.keys(schemas)) { power += links.sums[id]?.power ?? 0; gen += links.sums[id]?.gen ?? 0 }
  const net = gen - power
  const arrivals = Object.entries(links.inputs).map(([k, st]) => {
    const [sid, nid] = k.split(':')
    const n = schemas[sid]?.nodes?.[nid]
    return { sid, nid, n, st }
  }).filter(x => x.n)
  return (
    <div className="inspector">
      <h3>Vue d'ensemble</h3>
      <p className="sub">Tous les schémas de la partie</p>
      <div className="power">
        <div><span>Consommé</span><strong>{fmt(power, 0)} MW</strong></div>
        <div><span>Produit</span><strong>{fmt(gen, 0)} MW</strong></div>
        <div className={net >= 0 ? 'pos' : 'neg'}><span>Net</span><strong>{fmt(net, 0)} MW</strong></div>
      </div>
      <div className="sum-block">
        <h4>Liens entre schémas</h4>
        {arrivals.length === 0 && <p className="hint">Aucun pour l'instant.</p>}
        {arrivals.map(({ sid, nid, n, st }) => {
          const from = n!.link ? schemas[n!.link.schema]?.name ?? 'schéma supprimé' : '?'
          return (
            <button key={sid + nid} className={'ov-link-row ' + st.kind} onClick={() => open(sid, nid)}>
              <Icon src={itemIcon(n!.item!)} label={itemName(n!.item!, lang)} size={20} />
              <span>{from} → {schemas[sid].name}<small>{itemName(n!.item!, lang)}</small></span>
              <strong>{st.kind === 'broken' ? 'lien cassé' : `${fmt(n!.rate ?? 0)}/min`}</strong>
            </button>
          )
        })}
      </div>
      <p className="hint">Les flèches rouges signalent une sortie qui ne produit pas assez pour tous les schémas qui s'y servent. Glisse les cases pour ranger la carte (ton ami voit la même). Double-clic ou « Ouvrir » pour aller dans un schéma.</p>
    </div>
  )
}
