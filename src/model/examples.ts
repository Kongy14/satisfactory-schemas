import type { SEdge, SNode } from './types'

/** Ligne de pétrole complète : 1 puits pur à 250 % → carburant dilué + caoutchouc. */
export function oilLineExample(id: () => string): { nodes: Record<string, SNode>; edges: Record<string, SEdge>; alts: string[] } {
  const k: Record<string, string> = {}
  const n = (key: string, o: Omit<SNode, 'id'>): SNode => { k[key] = id(); return { id: k[key], ...o } }
  const list: SNode[] = [
    n('oil', { kind: 'source', x: 0, y: 0, building: 'Desc_OilPump_C', item: 'Desc_LiquidOil_C', purity: 'pure', count: 1, clock: 250, note: '3 éclats de surcadençage' }),
    n('water', { kind: 'source', x: 0, y: 460, building: 'Desc_WaterPump_C', item: 'Desc_Water_C', count: 17, clock: 100 }),
    n('hor', { kind: 'machine', x: 640, y: 0, recipe: 'Recipe_Alternate_HeavyOilResidue_C', mode: 'auto' }),
    n('rub', { kind: 'machine', x: 1280, y: -300, recipe: 'Recipe_ResidualRubber_C', mode: 'auto' }),
    n('pw', { kind: 'machine', x: 640, y: 460, recipe: 'Recipe_PackagedWater_C', mode: 'auto' }),
    n('dil', { kind: 'machine', x: 1280, y: 200, recipe: 'Recipe_Alternate_DilutedPackagedFuel_C', mode: 'auto' }),
    n('unp', { kind: 'machine', x: 1920, y: 200, recipe: 'Recipe_UnpackageFuel_C', mode: 'auto', note: 'Les bidons vides repartent au conditionneur d\'eau. Amorcer la boucle avec ~50 bidons par paire.' }),
    n('gen', { kind: 'generator', x: 2560, y: 200, building: 'Desc_GeneratorFuel_C', item: 'Desc_LiquidFuel_C', mode: 'auto' }),
    n('out', { kind: 'output', x: 1920, y: -300, label: 'Stockage caoutchouc' }),
  ]
  const links: [string, string, string][] = [
    ['oil', 'hor', 'Desc_LiquidOil_C'], ['hor', 'dil', 'Desc_HeavyOilResidue_C'], ['hor', 'rub', 'Desc_PolymerResin_C'],
    ['water', 'pw', 'Desc_Water_C'], ['water', 'rub', 'Desc_Water_C'], ['pw', 'dil', 'Desc_PackagedWater_C'],
    ['dil', 'unp', 'Desc_Fuel_C'], ['unp', 'pw', 'Desc_FluidCanister_C'], ['unp', 'gen', 'Desc_LiquidFuel_C'],
    ['rub', 'out', 'Desc_Rubber_C'],
  ]
  const edges: Record<string, SEdge> = {}
  for (const [a, b, item] of links) { const eid = id(); edges[eid] = { id: eid, source: k[a], target: k[b], item } }
  return {
    nodes: Object.fromEntries(list.map(x => [x.id, x])),
    edges,
    alts: ['Recipe_Alternate_HeavyOilResidue_C', 'Recipe_Alternate_DilutedPackagedFuel_C'],
  }
}
