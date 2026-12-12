import { plan, planToBoxes } from '../src/model/planner'
import { solve } from '../src/model/solver'
import { DEFAULT_SETTINGS } from '../src/data/game'

const check = (ok: boolean, msg: string) => { if (!ok) { console.error('ÉCHEC : ' + msg); process.exit(1) } console.log('ok  ' + msg) }
const near = (a: number, b: number) => Math.abs(a - b) < 1e-3
const S = { ...DEFAULT_SETTINGS, tier: 6 }
let k = 0
const id = () => 'n' + k++

// 5 placages intelligents / min, recettes normales jusqu'au minerai
const t = [{ item: 'Desc_SpaceElevatorPart_1_C', rate: 5 }]
const p = plan(t, S)
const by = (r: string) => p.steps.find(s => s.recipe === r)!
check(near(p.inputs.find(i => i.item === 'Desc_OreIron_C')!.rate, 116.25), 'minerai de fer : 116,25/min')
check(near(by('Recipe_SpaceElevatorPart_1_C').f, 2.5) && by('Recipe_SpaceElevatorPart_1_C').built === 3, 'placage : 2,5 → 3 assembleuses')
check(near(by('Recipe_Screw_C').f, 4.625), 'vis : 4,625 constructeurs')
check(near(by('Recipe_IngotIron_C').f, 3.875), 'lingots : 3,875 fonderies')
check(p.inputs[0].extractor?.building === 'Desc_MinerMk2_C' && p.inputs[0].extractor.count === 1, 'indice : 1 foreuse Mk.2 (116,25 ≤ 120)')

// les cases créées donnent bien 5 placages au calcul normal (sens direct)
const b = planToBoxes(p, t, id)
const sol = solve(b.nodes, b.edges)
const out = Object.values(b.nodes).find(n => n.kind === 'output')!
const got = sol.nodes[out.id].ins.find(i => i.item === 'Desc_SpaceElevatorPart_1_C')?.got ?? 0
check(near(got, 5), `les cases créées sortent 5 placages/min (${got})`)
for (const n of Object.values(b.nodes)) {
  if (n.kind !== 'machine') continue
  const step = p.steps.find(s => s.recipe === n.recipe)!
  check(near(sol.nodes[n.id].f, step.f), `${n.recipe} : ${sol.nodes[n.id].f.toFixed(3)} = ${step.f.toFixed(3)}`)
}

// « je l'ai déjà » : on s'arrête aux lingots
const p2 = plan(t, S, {}, new Set(['Desc_IronIngot_C']))
check(near(p2.inputs[0].rate, 116.25) && p2.inputs[0].kind === 'have' && !p2.steps.some(s => s.recipe === 'Recipe_IngotIron_C'), 'je l\'ai déjà : 116,25 lingots, pas de fonderie')

// sous-produit : plastique normal → résidu de pétrole lourd en trop
const p3 = plan([{ item: 'Desc_Plastic_C', rate: 60 }], S)
check(near(p3.inputs.find(i => i.item === 'Desc_LiquidOil_C')!.rate, 90), 'plastique 60 : 90 pétrole brut')
check(p3.surplus.some(([i, v]) => i === 'Desc_HeavyOilResidue_C' && near(v, 30)), 'plastique 60 : 30 résidu en trop')
const b3 = planToBoxes(p3, [{ item: 'Desc_Plastic_C', rate: 60 }], id)
const s3 = solve(b3.nodes, b3.edges)
const o3 = Object.values(b3.nodes).find(n => n.kind === 'output')!
check(near(s3.nodes[o3.id].ins.find(i => i.item === 'Desc_Plastic_C')!.got, 60), 'cases plastique : 60/min en sortie')

// circuits imprimés : plastique + feuilles de cuivre
const p4 = plan([{ item: 'Desc_CircuitBoard_C', rate: 15 }], S)
const b4 = planToBoxes(p4, [{ item: 'Desc_CircuitBoard_C', rate: 15 }], id)
const s4 = solve(b4.nodes, b4.edges)
const o4 = Object.values(b4.nodes).find(n => n.kind === 'output')!
check(near(s4.nodes[o4.id].ins.find(i => i.item === 'Desc_CircuitBoard_C')!.got, 15), 'cases circuits : 15/min en sortie')
console.log('Calcul à rebours : tout est bon.')
