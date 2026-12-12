import { GAME, POWER_EXP, PURITY } from '../data/game'
import type { SEdge, SNode } from './types'

export interface InPort { item: string; need: number; got: number }
export interface OutPort { item: string; made: number; sent: number }
export interface NodeResult {
  /** machines running at 100 % (exact) */
  f: number
  /** machines to build */
  built: number
  /** clock to set on every machine, percent */
  clock: number
  ins: InPort[]
  outs: OutPort[]
  /** MW consumed */
  power: number
  /** MW produced */
  gen: number
  unbounded: boolean
}
export interface Solution {
  nodes: Record<string, NodeResult>
  flows: Record<string, number>
}

const BIG = 1e9
const EPS = 1e-7

function cap(n: SNode): number {
  return Math.max(0, n.count ?? 1) * Math.max(0, n.clock ?? 100) / 100
}

/** Per-minute amount one machine at 100 % uses of `item`. */
function perMachineIn(n: SNode, item: string): number {
  if (n.kind === 'machine' && n.recipe) {
    const r = GAME.recipes[n.recipe]
    return r?.in.find(x => x[0] === item)?.[1] ?? 0
  }
  if (n.kind === 'generator' && n.building) {
    const g = GAME.buildings[n.building]
    if (item === 'Desc_Water_C' && g?.water) return g.water
    return g?.fuels?.find(f => f[0] === item)?.[1] ?? 0
  }
  return 0
}

/** Inputs (item, per machine at 100 %) of a machine or generator. */
function needsOf(n: SNode): [string, number][] {
  if (n.kind === 'machine' && n.recipe) return GAME.recipes[n.recipe]?.in ?? []
  if (n.kind === 'generator' && n.building && n.item) {
    const g = GAME.buildings[n.building]
    const fr = g?.fuels?.find(f => f[0] === n.item)
    if (!fr) return []
    return g?.water ? [[n.item, fr[1]], ['Desc_Water_C', g.water]] : [[n.item, fr[1]]]
  }
  return []
}

/**
 * How much `target` can take of `item`: limited by its other inputs (what it received
 * in the previous round) and, in manual mode, by its number of machines.
 */
function demand(target: SNode, item: string, got: Map<string, number> | undefined, loopIn: Set<string>): number {
  if (target.kind !== 'machine' && target.kind !== 'generator') return Infinity
  const per = perMachineIn(target, item)
  if (per <= 0) return Infinity
  let f = target.mode === 'manual' ? cap(target) : Infinity
  for (const [other, p] of needsOf(target)) {
    if (other === item || p <= 0) continue
    // an input that comes back through a loop (e.g. canisters) does not limit the demand
    if (loopIn.has(target.id + ':' + other)) continue
    f = Math.min(f, (got?.get(other) ?? BIG) / p)
  }
  return isFinite(f) ? f * per : Infinity
}

function evalNode(n: SNode, got: Map<string, number>): NodeResult {
  const r: NodeResult = { f: 0, built: 0, clock: 100, ins: [], outs: [], power: 0, gen: 0, unbounded: false }
  const clock = Math.max(1, Math.min(250, n.clock ?? 100))
  const count = Math.max(0, n.count ?? 1)

  if (n.kind === 'source') {
    const b = n.building ? GAME.buildings[n.building] : undefined
    if (!b || !n.item) return r
    const purity = b.purity ? PURITY[n.purity ?? 'normal'] : 1
    const per = (b.rate ?? 0) * purity * clock / 100
    r.f = count; r.built = count; r.clock = clock
    r.outs = [{ item: n.item, made: per * count, sent: 0 }]
    r.power = count * b.power * (clock / 100) ** POWER_EXP
    return r
  }
  if (n.kind === 'input') {
    if (!n.item) return r
    r.outs = [{ item: n.item, made: Math.max(0, n.rate ?? 0), sent: 0 }]
    return r
  }
  if (n.kind === 'output') {
    r.ins = [...got.entries()].map(([item, v]) => ({ item, need: v, got: v }))
    return r
  }

  // machine or generator
  let needs: [string, number][] = []
  let outs: [string, number][] = []
  let basePower = 0
  let genPower = 0
  if (n.kind === 'machine') {
    const rec = n.recipe ? GAME.recipes[n.recipe] : undefined
    if (!rec) return r
    needs = rec.in
    outs = rec.out
    basePower = GAME.buildings[rec.b]?.power ?? 0
  } else {
    const g = n.building ? GAME.buildings[n.building] : undefined
    if (!g || !n.item) return r
    const fr = g.fuels?.find(f => f[0] === n.item)
    if (!fr) return r
    needs = [[n.item, fr[1]]]
    if (g.water) needs.push(['Desc_Water_C', g.water])
    genPower = g.power
  }

  let avail = Infinity
  for (const [item, per] of needs) {
    if (per > 0) avail = Math.min(avail, (got.get(item) ?? 0) / per)
  }
  let f = avail
  if (n.mode === 'manual') f = Math.min(f, cap(n))
  if (!isFinite(f)) f = BIG
  r.unbounded = f >= BIG / 10
  r.f = f
  if (n.mode === 'manual') {
    r.built = count
    r.clock = clock
    r.power = count * basePower * (clock / 100) ** POWER_EXP
  } else {
    r.built = f > EPS ? Math.ceil(f - 1e-6) : 0
    r.clock = r.built > 0 ? (f / r.built) * 100 : 100
    r.power = r.built * basePower * (r.clock / 100) ** POWER_EXP
  }
  r.gen = f * genPower
  r.ins = needs.map(([item, per]) => ({ item, need: per * f, got: got.get(item) ?? 0 }))
  r.outs = outs.map(([item, per]) => ({ item, made: per * f, sent: 0 }))
  return r
}

/** Shares `amount` between links: fixed links first, then water-filling by demand. */
function share(amount: number, links: { e: SEdge; d: number }[]): Map<string, number> {
  const out = new Map<string, number>()
  let left = amount
  for (const { e } of links) {
    if (e.fixed != null && e.fixed >= 0) {
      const v = Math.min(e.fixed, left)
      out.set(e.id, v)
      left -= v
    }
  }
  let open = links.filter(l => !(l.e.fixed != null && l.e.fixed >= 0))
  while (open.length && left > EPS) {
    const part = left / open.length
    const next: typeof open = []
    let used = 0
    for (const l of open) {
      const already = out.get(l.e.id) ?? 0
      const room = l.d - already
      const v = Math.min(part, room)
      out.set(l.e.id, already + v)
      used += v
      if (room - v > EPS) next.push(l)
    }
    left -= used
    if (used <= EPS) break
    open = next
  }
  for (const { e } of links) if (!out.has(e.id)) out.set(e.id, 0)
  return out
}

export function solve(nodesRec: Record<string, SNode> = {}, edgesRec: Record<string, SEdge> = {}): Solution {
  const nodes = Object.values(nodesRec)
  const edges = Object.values(edgesRec).filter(e => nodesRec[e.source] && nodesRec[e.target])
  let flows: Record<string, number> = Object.fromEntries(edges.map(e => [e.id, BIG]))
  let results: Record<string, NodeResult> = {}

  const inBy = new Map<string, SEdge[]>()
  const outBy = new Map<string, SEdge[]>()
  for (const e of edges) {
    ;(inBy.get(e.target) ?? inBy.set(e.target, []).get(e.target)!).push(e)
    ;(outBy.get(e.source) ?? outBy.set(e.source, []).get(e.source)!).push(e)
  }

  // inputs that only arrive through a loop that comes back to the node
  const reach = (from: string, to: string): boolean => {
    const seen = new Set<string>([from])
    const stack = [from]
    while (stack.length) {
      const cur = stack.pop()!
      if (cur === to) return true
      for (const e of outBy.get(cur) ?? []) if (!seen.has(e.target)) { seen.add(e.target); stack.push(e.target) }
    }
    return false
  }
  const loopIn = new Set<string>()
  for (const n of nodes) {
    const byItem = new Map<string, SEdge[]>()
    for (const e of inBy.get(n.id) ?? []) (byItem.get(e.item) ?? byItem.set(e.item, []).get(e.item)!).push(e)
    for (const [item, es] of byItem) if (es.every(e => reach(n.id, e.source))) loopIn.add(n.id + ':' + item)
  }

  // edges that close a loop: restarted from the top in each round so that a loop
  // (e.g. canisters) settles at the level allowed by the rest of the factory
  const loopEdges = edges.filter(e => reach(e.target, e.source))
  let gots = new Map<string, Map<string, number>>()
  for (let round = 0; round < (loopEdges.length ? 4 : 1); round++) {
  for (const e of loopEdges) flows[e.id] = BIG
  for (let iter = 0; iter < 800; iter++) {
    results = {}
    const prevGots = gots
    gots = new Map<string, Map<string, number>>()
    for (const n of nodes) {
      const got = new Map<string, number>()
      for (const e of inBy.get(n.id) ?? []) got.set(e.item, (got.get(e.item) ?? 0) + flows[e.id])
      gots.set(n.id, got)
      results[n.id] = evalNode(n, got)
    }
    const next: Record<string, number> = {}
    for (const n of nodes) {
      const res = results[n.id]
      const outs = outBy.get(n.id) ?? []
      for (const port of res.outs) {
        const links = outs.filter(e => e.item === port.item)
          .map(e => ({ e, d: demand(nodesRec[e.target], e.item, (round > 0 || iter > 0 ? prevGots : gots).get(e.target), loopIn) }))
        if (!links.length) continue
        const s = share(port.made, links)
        for (const [id, v] of s) next[id] = v
      }
      for (const e of outs) if (!(e.id in next)) next[e.id] = 0
    }
    let delta = 0
    for (const e of edges) delta = Math.max(delta, Math.abs((next[e.id] ?? 0) - flows[e.id]))
    flows = next
    if (delta < 1e-6) break
  }
  }

  // final pass so "got" and "sent" match the converged flows
  for (const n of nodes) {
    const got = new Map<string, number>()
    for (const e of inBy.get(n.id) ?? []) got.set(e.item, (got.get(e.item) ?? 0) + (flows[e.id] ?? 0))
    results[n.id] = evalNode(n, got)
    for (const port of results[n.id].outs) {
      port.sent = (outBy.get(n.id) ?? []).filter(e => e.item === port.item).reduce((a, e) => a + (flows[e.id] ?? 0), 0)
    }
  }
  return { nodes: results, flows }
}

export interface Summary {
  power: number
  gen: number
  buildings: Record<string, number>
  inputs: Record<string, number>
  outputs: Record<string, number>
  loose: Record<string, number>
  excess: Record<string, number>
  short: Record<string, number>
  unbounded: number
}

export function summarize(nodesRec: Record<string, SNode> = {}, sol: Solution): Summary {
  const s: Summary = { power: 0, gen: 0, buildings: {}, inputs: {}, outputs: {}, loose: {}, excess: {}, short: {}, unbounded: 0 }
  const add = (o: Record<string, number>, k: string, v: number) => { if (v > 1e-4) o[k] = (o[k] ?? 0) + v }
  for (const n of Object.values(nodesRec)) {
    const r = sol.nodes[n.id]
    if (!r) continue
    s.power += r.power
    s.gen += r.gen
    if (r.unbounded) s.unbounded++
    const b = n.kind === 'machine' ? (n.recipe ? GAME.recipes[n.recipe]?.b : undefined) : n.building
    if (b && r.built > 0) s.buildings[b] = (s.buildings[b] ?? 0) + r.built
    if (n.kind === 'source' || n.kind === 'input') for (const o of r.outs) add(s.inputs, o.item, o.made)
    if (n.kind === 'output') for (const i of r.ins) add(s.outputs, i.item, i.got)
    if (n.kind !== 'output') for (const o of r.outs) add(s.loose, o.item, o.made - o.sent)
    if (n.kind === 'machine' || n.kind === 'generator') {
      for (const i of r.ins) add(s.excess, i.item, i.got - i.need)
      if (n.mode === 'manual') for (const i of shortages(n, r)) add(s.short, i.item, i.missing)
    }
  }
  return s
}

/** For a node with a fixed number of machines: what is missing to run them at their clock. */
export function shortages(n: SNode, r: NodeResult): { item: string; missing: number }[] {
  if (n.mode !== 'manual') return []
  const c = cap(n)
  return r.ins
    .map(i => ({ item: i.item, missing: perMachineIn(n, i.item) * c - i.got }))
    .filter(x => x.missing > 1e-4)
}
