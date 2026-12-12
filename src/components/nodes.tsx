import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { memo } from 'react'
import {
  GAME, buildingIcon, buildingName, fmt, itemIcon, itemName, recipeName, PURITY,
} from '../data/game'
import { useApp } from '../ctx'
import type { SNode } from '../model/types'
import { shortages, type NodeResult } from '../model/solver'
import { key, outputName } from '../model/links'
import { Icon } from './Icon'

export type FNode = Node<{ id: string }>

const EPS = 0.01
const PURITY_FR = { impure: 'impur', normal: 'normal', pure: 'pur' } as const

function InRow({ n, r, item, need, got }: { n: SNode; r: NodeResult; item: string; need: number; got: number }) {
  const { lang, linked, requestAdd } = useApp()
  const has = linked.has(`${n.id}:${item}:in`)
  const missing = shortages(n, r).find(x => x.item === item)?.missing ?? 0
  let state = ''
  let note = ''
  if (!has) { state = 'warn'; note = 'non alimenté' }
  else if (missing > EPS) { state = 'bad'; note = `manque ${fmt(missing)}` }
  else if (got - need > EPS) { state = 'warn'; note = `+${fmt(got - need)} en trop` }
  return (
    <div className={'row in ' + state}>
      <Handle type="target" position={Position.Left} id={`in:${item}`} className={GAME.items[item]?.liq ? 'h-liq' : 'h-solid'} />
      <Icon src={itemIcon(item)} label={itemName(item, lang)} size={22} />
      <span className="row-name">{itemName(item, lang)}</span>
      <span className="row-rate">{fmt(n.kind === 'output' ? got : need)}<small>/min</small></span>
      {note && <span className="row-note">{note}</span>}
      {!has && n.kind !== 'output' && (
        <button className="plus" title="Ajouter un fournisseur" onClick={e => { e.stopPropagation(); requestAdd({ from: n.id, item, dir: 'in' }) }}>+</button>
      )}
    </div>
  )
}

function OutRow({ n, item, made, sent }: { n: SNode; item: string; made: number; sent: number }) {
  const { lang, requestAdd } = useApp()
  const loose = made - sent > EPS
  return (
    <div className={'row out ' + (loose ? 'bad' : '')}>
      <button className="plus" title="Brancher vers…" onClick={e => { e.stopPropagation(); requestAdd({ from: n.id, item, dir: 'out' }) }}>+</button>
      {loose && <span className="row-note">{fmt(made - sent)} sans destination</span>}
      <span className="row-rate">{fmt(made)}<small>/min</small></span>
      <span className="row-name">{itemName(item, lang)}</span>
      <Icon src={itemIcon(item)} label={itemName(item, lang)} size={22} />
      <Handle type="source" position={Position.Right} id={`out:${item}`} className={GAME.items[item]?.liq ? 'h-liq' : 'h-solid'} />
    </div>
  )
}

function Header({ icon, iconLabel, title, sub, badge, kind }: { icon: string | null; iconLabel?: string; title: string; sub?: string; badge?: string; kind: string }) {
  return (
    <div className={'node-head k-' + kind}>
      <Icon src={icon} label={iconLabel ?? title} size={40} />
      <div className="node-title">
        <div className="t1">{title}</div>
        {sub && <div className="t2">{sub}</div>}
      </div>
      {badge && <div className="badge">{badge}</div>}
    </div>
  )
}

export const MachineNode = memo(function MachineNode({ data, selected }: NodeProps<FNode>) {
  const { lang, nodes, sol } = useApp()
  const n = nodes[data.id]
  const r = sol.nodes[data.id]
  if (!n || !r) return null
  const rec = n.recipe ? GAME.recipes[n.recipe] : undefined
  if (!rec) return <div className="node bad">Recette inconnue</div>
  const count = n.mode === 'manual' ? `×${n.count ?? 1}` : `×${r.built}`
  return (
    <div className={'node ' + (selected ? 'sel' : '')}>
      <Header kind="machine" icon={buildingIcon(rec.b)} iconLabel={buildingName(rec.b, lang)} title={`${count} ${buildingName(rec.b, lang)}`}
        sub={recipeName(n.recipe!, lang)} badge={`${fmt(r.clock)} %`} />
      <div className="ports">
        <div className="col">{r.ins.map(i => <InRow key={i.item} n={n} r={r} {...i} />)}</div>
        <div className="col">{r.outs.map(o => <OutRow key={o.item} n={n} {...o} />)}</div>
      </div>
      <div className="node-foot">
        <span>{n.mode === 'manual' ? 'Nombre fixé' : 'Ajusté à ce qui arrive'}</span>
        <span>{fmt(r.f, 2)} machines à 100 %</span>
        <span>{fmt(r.power)} MW</span>
      </div>
      {r.unbounded && <div className="node-warn">Boucle sans entrée : ajoute une source.</div>}
      {n.note && <div className="node-note">{n.note}</div>}
    </div>
  )
})

export const SourceNode = memo(function SourceNode({ data, selected }: NodeProps<FNode>) {
  const { lang, nodes, sol } = useApp()
  const n = nodes[data.id]
  const r = sol.nodes[data.id]
  if (!n || !r || !n.building || !n.item) return null
  const b = GAME.buildings[n.building]
  const sub = `${b?.purity ? 'Gisement ' + PURITY_FR[n.purity ?? 'normal'] + ' · ' : ''}${n.clock ?? 100} %`
  return (
    <div className={'node ' + (selected ? 'sel' : '')}>
      <Header kind="source" icon={buildingIcon(n.building)} iconLabel={buildingName(n.building, lang)} title={`×${n.count ?? 1} ${buildingName(n.building, lang)}`}
        sub={sub} badge={b?.purity ? `×${PURITY[n.purity ?? 'normal']}` : undefined} />
      <div className="ports single">
        {r.outs.map(o => <OutRow key={o.item} n={n} {...o} />)}
      </div>
      <div className="node-foot"><span>{fmt(r.power)} MW</span></div>
      {n.note && <div className="node-note">{n.note}</div>}
    </div>
  )
})

export const InputNode = memo(function InputNode({ data, selected }: NodeProps<FNode>) {
  const { lang, nodes, sol, cur, schemas, links, goTo } = useApp()
  const n = nodes[data.id]
  const r = sol.nodes[data.id]
  if (!n || !r || !n.item) return null
  const link = n.link
  const st = link && cur ? links.inputs[key(cur, n.id)] : undefined
  const src = link ? schemas[link.schema] : undefined
  const sub = link
    ? `${itemName(n.item, lang)} depuis ${src?.name ?? 'un schéma supprimé'}`
    : `${itemName(n.item, lang)} venant d'ailleurs`
  return (
    <div className={'node ' + (selected ? 'sel' : '') + (link ? ' linked' : '')}>
      <Header kind="input" icon={itemIcon(n.item)} title={n.label || (link && src ? `Arrivée de ${src.name}` : 'Arrivée')} sub={sub} />
      {link && st && (
        <div className={'link-bar ' + st.kind}>
          {st.kind === 'broken'
            ? <span>Lien cassé : {st.why === 'schema' ? 'le schéma source a été supprimé' : 'la sortie source a été supprimée'}</span>
            : <>
              <span>{st.kind === 'short'
                ? `La sortie ne suffit pas : ${fmt(st.asked)} demandés pour ${fmt(st.available)} produits`
                : `${outputName(src?.nodes?.[link.node], src)} · ${fmt(st.available - st.asked)}/min encore libres`}</span>
              <button className="ghost small nodrag" title="Ouvrir le schéma source" onClick={e => { e.stopPropagation(); goTo(link.schema, link.node) }}>Ouvrir ↗</button>
            </>}
        </div>
      )}
      <div className="ports single">{r.outs.map(o => <OutRow key={o.item} n={n} {...o} />)}</div>
      {n.note && <div className="node-note">{n.note}</div>}
    </div>
  )
})

export const GeneratorNode = memo(function GeneratorNode({ data, selected }: NodeProps<FNode>) {
  const { lang, nodes, sol } = useApp()
  const n = nodes[data.id]
  const r = sol.nodes[data.id]
  if (!n || !r || !n.building) return null
  const count = n.mode === 'manual' ? `×${n.count ?? 1}` : `×${r.built}`
  return (
    <div className={'node ' + (selected ? 'sel' : '')}>
      <Header kind="generator" icon={buildingIcon(n.building)} iconLabel={buildingName(n.building, lang)} title={`${count} ${buildingName(n.building, lang)}`}
        sub={n.item ? itemName(n.item, lang) : ''} badge={`${fmt(r.clock)} %`} />
      <div className="ports single">{r.ins.map(i => <InRow key={i.item} n={n} r={r} {...i} />)}</div>
      <div className="node-foot gen"><span>Produit</span><strong>{fmt(r.gen, 0)} MW</strong></div>
      {n.note && <div className="node-note">{n.note}</div>}
    </div>
  )
})

export const OutputNode = memo(function OutputNode({ data, selected }: NodeProps<FNode>) {
  const { lang, nodes, sol, cur, schemas, links, goTo } = useApp()
  const n = nodes[data.id]
  const r = sol.nodes[data.id]
  if (!n || !r) return null
  const shared = cur ? links.outputs[key(cur, n.id)] ?? [] : []
  const extra = shared.filter(o => o.consumers.length && !r.ins.some(i => i.item === o.item))
  const rows = [...r.ins.map(i => ({ item: i.item, got: i.got })), ...extra.map(o => ({ item: o.item, got: 0 }))]
  return (
    <div className={'node out-node ' + (selected ? 'sel' : '')}>
      <Header kind="output" icon={null} title={n.label || 'Sortie'} sub="Stockage, autre usine ou AWESOME Sink" />
      <div className="ports single">
        <Handle type="target" position={Position.Left} id="in:any" className="h-any" />
        {rows.length === 0 && <div className="row empty">Relie ici ce qui part de l'usine</div>}
        {rows.map(i => {
          const o = shared.find(x => x.item === i.item)
          const left = o ? i.got - o.asked : 0
          const short = !!o && o.consumers.length > 0 && left < -1e-4
          return (
            <div key={i.item} className="out-item">
              <div className={'row in ' + (short ? 'bad' : '')}>
                <Icon src={itemIcon(i.item)} label={itemName(i.item, lang)} size={22} />
                <span className="row-name">{itemName(i.item, lang)}</span>
                <span className="row-rate">{fmt(i.got)}<small>/min</small></span>
              </div>
              {o && o.consumers.length > 0 && (
                <div className="consumers">
                  {o.consumers.map(c => (
                    <button key={c.schema + c.node} className="consumer nodrag" title="Ouvrir ce schéma" onClick={e => { e.stopPropagation(); goTo(c.schema, c.node) }}>
                      <span>→ {schemas[c.schema]?.name ?? '?'}</span><strong>{fmt(c.rate)}/min</strong>
                    </button>
                  ))}
                  <div className={'consumer total ' + (short ? 'bad' : '')}>
                    <span>{short ? 'Manque' : 'Reste'}</span><strong>{fmt(Math.abs(left))}/min</strong>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {n.note && <div className="node-note">{n.note}</div>}
    </div>
  )
})

// prefixed names: React Flow has built-in "input" and "output" styles
export const nodeTypes = {
  n_machine: MachineNode,
  n_source: SourceNode,
  n_input: InputNode,
  n_generator: GeneratorNode,
  n_output: OutputNode,
}
