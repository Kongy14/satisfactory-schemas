import { solve, summarize } from '../src/model/solver'
import type { SEdge, SNode } from '../src/model/types'

const N = (o: Partial<SNode> & { id: string; kind: SNode['kind'] }): SNode => ({ x: 0, y: 0, ...o }) as SNode
const nodes: Record<string, SNode> = {}
const edges: Record<string, SEdge> = {}
const add = (n: SNode) => { nodes[n.id] = n }
let k = 0
const link = (source: string, target: string, item: string) => { const id = 'e' + k++; edges[id] = { id, source, target, item } }

add(N({ id: 'oil', kind: 'source', building: 'Desc_OilPump_C', item: 'Desc_LiquidOil_C', purity: 'pure', count: 1, clock: 250 }))
add(N({ id: 'water', kind: 'source', building: 'Desc_WaterPump_C', item: 'Desc_Water_C', count: 17, clock: 100 }))
add(N({ id: 'hor', kind: 'machine', recipe: 'Recipe_Alternate_HeavyOilResidue_C', mode: 'auto' }))
add(N({ id: 'pw', kind: 'machine', recipe: 'Recipe_PackagedWater_C', mode: 'auto' }))
add(N({ id: 'dil', kind: 'machine', recipe: 'Recipe_Alternate_DilutedPackagedFuel_C', mode: 'auto' }))
add(N({ id: 'unp', kind: 'machine', recipe: 'Recipe_UnpackageFuel_C', mode: 'auto' }))
add(N({ id: 'rub', kind: 'machine', recipe: 'Recipe_ResidualRubber_C', mode: 'auto' }))
add(N({ id: 'gen', kind: 'generator', building: 'Desc_GeneratorFuel_C', item: 'Desc_LiquidFuel_C', mode: 'auto' }))
add(N({ id: 'out', kind: 'output' }))
link('oil', 'hor', 'Desc_LiquidOil_C')
link('hor', 'dil', 'Desc_HeavyOilResidue_C')
link('hor', 'rub', 'Desc_PolymerResin_C')
link('water', 'pw', 'Desc_Water_C')
link('water', 'rub', 'Desc_Water_C')
link('pw', 'dil', 'Desc_PackagedWater_C')
link('dil', 'unp', 'Desc_Fuel_C')
link('unp', 'pw', 'Desc_FluidCanister_C')
link('unp', 'gen', 'Desc_LiquidFuel_C')
link('rub', 'out', 'Desc_Rubber_C')

const sol = solve(nodes, edges)
for (const [id, r] of Object.entries(sol.nodes)) {
  console.log(id.padEnd(6), 'f=', r.f.toFixed(3), 'built', r.built, 'clock', r.clock.toFixed(1),
    'in', r.ins.map(i => `${i.item.replace('Desc_', '')}:${i.need.toFixed(1)}/${i.got.toFixed(1)}`).join(' '),
    'out', r.outs.map(o => `${o.item.replace('Desc_', '')}:${o.made.toFixed(1)}>${o.sent.toFixed(1)}`).join(' '),
    'MW', r.power.toFixed(0), r.gen.toFixed(0))
}
const s = summarize(nodes, sol)
console.log(JSON.stringify(s))
