import type { Schema, SNode } from './types'
import { solve, summarize, type Solution, type Summary } from './solver'

const EPS = 1e-4

/** An Arrivée that takes its product from a Sortie of another schema. */
export interface Consumer { schema: string; node: string; rate: number }

export interface OutputItem {
  item: string
  /** what reaches the Sortie in its own schema */
  got: number
  /** what other schemas ask for */
  asked: number
  consumers: Consumer[]
}

export type InputState =
  | { kind: 'ok'; available: number; asked: number }
  | { kind: 'short'; available: number; asked: number }
  | { kind: 'broken'; why: 'schema' | 'node' }

export interface LinkSource {
  schema: string
  node: string
  item: string
  got: number
  left: number
}

export interface OverviewFlow { from: string; to: string; item: string; rate: number; short: boolean }

export interface Links {
  sols: Record<string, Solution>
  sums: Record<string, Summary>
  /** key `schema:node` of a Sortie → its items with their consumers */
  outputs: Record<string, OutputItem[]>
  /** key `schema:node` of a linked Arrivée → its state */
  inputs: Record<string, InputState>
  flows: OverviewFlow[]
}

export const key = (schema: string, node: string) => schema + ':' + node

export function outputName(n: SNode | undefined, schema: Schema | undefined): string {
  if (!n) return 'Sortie supprimée'
  if (n.label) return n.label
  const outs = Object.values(schema?.nodes ?? {}).filter(x => x.kind === 'output').sort((a, b) => a.y - b.y || a.x - b.x)
  return outs.length > 1 ? `Sortie ${outs.findIndex(x => x.id === n.id) + 1}` : 'Sortie'
}

/** Each schema is solved on its own; links only compare what is asked to what is produced. */
export function computeLinks(schemas: Record<string, Schema> = {}): Links {
  const sols: Record<string, Solution> = {}
  const sums: Record<string, Summary> = {}
  for (const s of Object.values(schemas)) {
    sols[s.id] = solve(s.nodes ?? {}, s.edges ?? {})
    sums[s.id] = summarize(s.nodes ?? {}, sols[s.id])
  }

  const outputs: Record<string, OutputItem[]> = {}
  const itemOf = (sid: string, nid: string, item: string): OutputItem | undefined => {
    const k = key(sid, nid)
    if (!outputs[k]) {
      const r = sols[sid]?.nodes[nid]
      outputs[k] = (r?.ins ?? []).map(i => ({ item: i.item, got: i.got, asked: 0, consumers: [] }))
    }
    let o = outputs[k].find(x => x.item === item)
    if (!o) { o = { item, got: 0, asked: 0, consumers: [] }; outputs[k].push(o) }
    return o
  }
  // every Sortie gets its rows, even without consumers
  for (const s of Object.values(schemas)) {
    for (const n of Object.values(s.nodes ?? {})) {
      if (n.kind !== 'output') continue
      const r = sols[s.id]?.nodes[n.id]
      outputs[key(s.id, n.id)] = (r?.ins ?? []).map(i => ({ item: i.item, got: i.got, asked: 0, consumers: [] }))
    }
  }

  const inputs: Record<string, InputState> = {}
  const linked: { s: string; n: SNode; o: OutputItem }[] = []
  for (const s of Object.values(schemas)) {
    for (const n of Object.values(s.nodes ?? {})) {
      if (n.kind !== 'input' || !n.link || !n.item) continue
      const src = schemas[n.link.schema]
      const out = src?.nodes?.[n.link.node]
      if (!src) { inputs[key(s.id, n.id)] = { kind: 'broken', why: 'schema' }; continue }
      if (!out || out.kind !== 'output') { inputs[key(s.id, n.id)] = { kind: 'broken', why: 'node' }; continue }
      const o = itemOf(src.id, out.id, n.item)!
      const rate = Math.max(0, n.rate ?? 0)
      o.asked += rate
      o.consumers.push({ schema: s.id, node: n.id, rate })
      linked.push({ s: s.id, n, o })
    }
  }
  for (const { s, n, o } of linked) {
    const st = o.asked - o.got > EPS ? 'short' : 'ok'
    inputs[key(s, n.id)] = { kind: st, available: o.got, asked: o.asked }
  }

  const fmap = new Map<string, OverviewFlow>()
  for (const { s, n, o } of linked) {
    const from = n.link!.schema
    const k = `${from}>${s}>${n.item}`
    const f = fmap.get(k) ?? { from, to: s, item: n.item!, rate: 0, short: false }
    f.rate += Math.max(0, n.rate ?? 0)
    if (o.asked - o.got > EPS) f.short = true
    fmap.set(k, f)
  }

  return { sols, sums, outputs, inputs, flows: [...fmap.values()] }
}

/** Sorties of other schemas that receive `item`, with what is still free. */
export function sourcesFor(links: Links, schemas: Record<string, Schema>, item: string | undefined, exclude: string | null): LinkSource[] {
  const res: LinkSource[] = []
  for (const [k, items] of Object.entries(links.outputs)) {
    const [schema, node] = k.split(':')
    if (schema === exclude || !schemas[schema]) continue
    for (const o of items) {
      if (item && o.item !== item) continue
      if (o.got <= EPS && !o.consumers.length) continue
      res.push({ schema, node, item: o.item, got: o.got, left: o.got - o.asked })
    }
  }
  return res
}
