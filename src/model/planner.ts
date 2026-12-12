import { GAME, POWER_EXP, buildingAvailable, recipeAvailable, type GameSettings } from '../data/game'

/**
 * Backward calculation: "I want 5 smart plating per minute" → machines, inputs, power.
 * Every product is made by one recipe (the player's choice, or a sensible default).
 */

export interface Target { item: string; rate: number }

export interface Step {
  item: string
  recipe: string
  building: string
  /** what this step must make of `item` per minute */
  rate: number
  /** machines at 100 % (exact) */
  f: number
  built: number
  clock: number
  power: number
  ins: [string, number][]
  outs: [string, number][]
  depth: number
  locked: boolean
}

export type InputKind = 'resource' | 'have' | 'norecipe' | 'loop'
export interface PlanInput { item: string; rate: number; kind: InputKind; depth: number; extractor?: { building: string; count: number } }

export interface Plan {
  steps: Step[]
  inputs: PlanInput[]
  /** by-products nobody uses */
  surplus: [string, number][]
  /** by-products that replace part of a step */
  reused: [string, number][]
  power: number
  buildings: Record<string, number>
}

const EPS = 1e-6
const EXCLUDED_BUILDINGS = new Set(['Desc_Converter_C', 'Desc_QuantumEncoder_C', 'Desc_HadronCollider_C'])

/** Resources that come out of the ground (or a well): the chain stops there. */
export const RESOURCES = new Set(
  Object.values(GAME.buildings).filter(b => b.kind === 'extractor').flatMap(b => b.resources ?? []),
)
RESOURCES.add('Desc_NitrogenGas_C')

/** Recipes able to make `item`, best first. */
export function recipesFor(item: string, s: GameSettings): string[] {
  const list = Object.entries(GAME.recipes).filter(([id, r]) =>
    r.out.some(o => o[0] === item) && !id.startsWith('Recipe_Unpackage') && !EXCLUDED_BUILDINGS.has(r.b))
  const score = ([id, r]: [string, typeof GAME.recipes[string]]) =>
    (recipeAvailable(id, s) ? 0 : 100) + (r.out[0][0] === item ? 0 : 10) + (r.alt ? 5 : 0)
    + (id.startsWith('Recipe_Residual') ? 2 : 0) + r.in.length * 0.1
  return list.sort((a, b) => score(a) - score(b)).map(([id]) => id)
}

/** Items that some recipe can produce: the list offered as targets. */
export function producibleItems(): string[] {
  const set = new Set<string>()
  for (const [id, r] of Object.entries(GAME.recipes)) {
    if (id.startsWith('Recipe_Unpackage') || EXCLUDED_BUILDINGS.has(r.b)) continue
    for (const [it] of r.out) if (GAME.items[it]) set.add(it)
  }
  return [...set]
}

function bestExtractor(item: string, s: GameSettings): string | undefined {
  return Object.entries(GAME.buildings)
    .filter(([id, b]) => b.kind === 'extractor' && b.resources?.includes(item) && buildingAvailable(id, s))
    .sort((a, b) => (b[1].rate ?? 0) - (a[1].rate ?? 0))[0]?.[0]
}

export function plan(targets: Target[], s: GameSettings, choice: Record<string, string> = {}, have: Set<string> = new Set()): Plan {
  const wanted = targets.filter(t => t.item && t.rate > 0)
  const recipeOf = (item: string): string | undefined => {
    if (have.has(item) || RESOURCES.has(item)) return undefined
    const c = choice[item]
    if (c && GAME.recipes[c]?.out.some(o => o[0] === item)) return c
    return recipesFor(item, s)[0]
  }

  // order: every product before its ingredients (consumers first)
  const order: string[] = []
  const state = new Map<string, 'open' | 'done'>()
  const loops = new Set<string>()
  const visit = (item: string) => {
    const st = state.get(item)
    if (st === 'done') return
    if (st === 'open') { loops.add(item); return }
    state.set(item, 'open')
    const r = recipeOf(item)
    if (r) for (const [i] of GAME.recipes[r].in) visit(i)
    state.set(item, 'done')
    order.push(item)
  }
  for (const t of wanted) visit(t.item)
  order.reverse()

  const demand = new Map<string, number>()
  const depth = new Map<string, number>()
  const supply = new Map<string, number>()
  for (const t of wanted) { demand.set(t.item, (demand.get(t.item) ?? 0) + t.rate); depth.set(t.item, 0) }

  const steps: Step[] = []
  const inputs: PlanInput[] = []
  const reused: [string, number][] = []
  for (const item of order) {
    let need = demand.get(item) ?? 0
    const d = depth.get(item) ?? 0
    const free = supply.get(item) ?? 0
    if (free > EPS && need > EPS) {
      const use = Math.min(free, need)
      reused.push([item, use])
      supply.set(item, free - use)
      need -= use
    }
    if (need <= EPS) continue
    const r = loops.has(item) ? undefined : recipeOf(item)
    if (!r) {
      const kind: InputKind = loops.has(item) ? 'loop' : have.has(item) ? 'have' : RESOURCES.has(item) ? 'resource' : 'norecipe'
      const inp: PlanInput = { item, rate: need, kind, depth: d }
      if (kind === 'resource') {
        const b = bestExtractor(item, s)
        if (b) inp.extractor = { building: b, count: Math.ceil(need / (GAME.buildings[b].rate ?? 1) - EPS) }
      }
      inputs.push(inp)
      continue
    }
    const rec = GAME.recipes[r]
    const per = rec.out.find(o => o[0] === item)![1]
    const f = need / per
    const built = Math.ceil(f - EPS)
    const clock = built ? (f / built) * 100 : 100
    const power = built * (GAME.buildings[rec.b]?.power ?? 0) * (clock / 100) ** POWER_EXP
    steps.push({
      item, recipe: r, building: rec.b, rate: need, f, built, clock, power, depth: d,
      ins: rec.in.map(([i, a]) => [i, a * f]), outs: rec.out.map(([o, a]) => [o, a * f]),
      locked: !recipeAvailable(r, s),
    })
    for (const [i, a] of rec.in) {
      demand.set(i, (demand.get(i) ?? 0) + a * f)
      depth.set(i, Math.max(depth.get(i) ?? 0, d + 1))
    }
    for (const [o, a] of rec.out) if (o !== item) supply.set(o, (supply.get(o) ?? 0) + a * f)
  }

  const surplus = [...supply.entries()].filter(([, v]) => v > 1e-4)
  const buildings: Record<string, number> = {}
  let power = 0
  for (const st of steps) { buildings[st.building] = (buildings[st.building] ?? 0) + st.built; power += st.power }
  return { steps, inputs, surplus, reused, power, buildings }
}

export interface Built {
  nodes: Record<string, import('./types').SNode>
  edges: Record<string, import('./types').SEdge>
}

/**
 * Boxes and links for a plan, laid out in columns: raw inputs on the left, the Sortie on the right.
 * `links` gives, for items the player already has, a Sortie of another schema to take them from.
 */
export function planToBoxes(
  p: Plan, targets: Target[], newId: () => string, origin = { x: 0, y: 0 },
  links: Record<string, { schema: string; node: string }> = {}, outputLabel = '',
): Built {
  const nodes: Built['nodes'] = {}
  const edges: Built['edges'] = {}
  const maxDepth = Math.max(0, ...p.steps.map(s => s.depth), ...p.inputs.map(i => i.depth))
  const colX = (d: number) => origin.x + (maxDepth - d) * 640
  const colY = new Map<number, number>()
  const place = (d: number, h: number) => {
    const y = colY.get(d) ?? origin.y
    colY.set(d, y + h)
    return y
  }

  const producer = new Map<string, string>()
  const byproducers = new Map<string, string[]>()
  for (const st of [...p.steps].sort((a, b) => a.depth - b.depth)) {
    const id = newId()
    producer.set(st.item, id)
    nodes[id] = { id, kind: 'machine', recipe: st.recipe, mode: 'auto', count: 1, clock: 100, x: colX(st.depth), y: place(st.depth, 60 + 46 * Math.max(st.ins.length, st.outs.length) + 80) }
    for (const [o] of st.outs) if (o !== st.item) byproducers.set(o, [...(byproducers.get(o) ?? []), id])
  }
  for (const inp of [...p.inputs].sort((a, b) => a.depth - b.depth)) {
    const id = newId()
    producer.set(inp.item, id)
    const n: import('./types').SNode = { id, kind: 'input', item: inp.item, rate: Math.round(inp.rate * 1000) / 1000, x: colX(inp.depth), y: place(inp.depth, 170) }
    if (inp.extractor) n.note = `≈ ${inp.extractor.count} × ${GAME.buildings[inp.extractor.building]?.fr ?? ''} (gisement normal, 100 %)`
    if (links[inp.item]) n.link = links[inp.item]
    nodes[id] = n
  }
  const outId = newId()
  nodes[outId] = { id: outId, kind: 'output', label: outputLabel, x: colX(-1), y: origin.y }

  const link = (source: string, target: string, item: string, fixed?: number) => {
    if (Object.values(edges).some(e => e.source === source && e.target === target && e.item === item)) return
    const id = newId()
    edges[id] = { id, source, target, item, ...(fixed != null ? { fixed: Math.round(fixed * 1000) / 1000 } : {}) }
  }
  const reused = new Set(p.reused.map(r => r[0]))
  // planned flow of each link, used to fix the split where one box feeds several
  const planned = new Map<string, number>()
  for (const st of p.steps) {
    const to = producer.get(st.item)!
    for (const [i, amount] of st.ins) {
      const main = producer.get(i)
      if (main) { link(main, to, i); if (!reused.has(i)) planned.set(`${main}>${to}>${i}`, amount) }
      if (reused.has(i)) for (const b of byproducers.get(i) ?? []) link(b, to, i)
    }
  }
  for (const t of targets) {
    if (!t.item || t.rate <= 0) continue
    const from = producer.get(t.item)
    if (from) link(from, outId, t.item, t.rate)
    else for (const b of byproducers.get(t.item) ?? []) link(b, outId, t.item)
  }
  for (const [item, rate] of p.surplus) {
    const bs = byproducers.get(item) ?? []
    for (const b of bs) link(b, outId, item, bs.length === 1 ? rate : undefined)
  }
  const fan = new Map<string, number>()
  for (const e of Object.values(edges)) fan.set(e.source + '>' + e.item, (fan.get(e.source + '>' + e.item) ?? 0) + 1)
  for (const e of Object.values(edges)) {
    const f = planned.get(`${e.source}>${e.target}>${e.item}`)
    if (e.fixed == null && f != null && (fan.get(e.source + '>' + e.item) ?? 0) > 1) e.fixed = Math.round(f * 1000) / 1000
  }
  return { nodes, edges }
}
