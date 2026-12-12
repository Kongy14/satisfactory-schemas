import { computeLinks, sourcesFor } from '../src/model/links'
import type { Schema, SNode } from '../src/model/types'

const N = (o: Partial<SNode> & { id: string; kind: SNode['kind'] }): SNode => ({ x: 0, y: 0, ...o }) as SNode
const check = (ok: boolean, msg: string) => { if (!ok) { console.error('ÉCHEC : ' + msg); process.exit(1) } console.log('ok  ' + msg) }

// Cuivre : 60 lingots → 2 constructeurs de feuilles = 30 feuilles/min vers une Sortie
const cuivre: Schema = {
  id: 'cu', name: 'Cuivre', createdAt: 1,
  nodes: {
    ing: N({ id: 'ing', kind: 'input', item: 'Desc_CopperIngot_C', rate: 60 }),
    sh: N({ id: 'sh', kind: 'machine', recipe: 'Recipe_CopperSheet_C', mode: 'auto' }),
    out: N({ id: 'out', kind: 'output', label: 'Feuilles' }),
  },
  edges: {
    a: { id: 'a', source: 'ing', target: 'sh', item: 'Desc_CopperIngot_C' },
    b: { id: 'b', source: 'sh', target: 'out', item: 'Desc_CopperSheet_C' },
  },
}
const petrole: Schema = {
  id: 'pe', name: 'Pétrole', createdAt: 2,
  nodes: { arr: N({ id: 'arr', kind: 'input', item: 'Desc_CopperSheet_C', rate: 15, link: { schema: 'cu', node: 'out' } }) },
}
const fer: Schema = {
  id: 'fe', name: 'Fer', createdAt: 3,
  nodes: { arr: N({ id: 'arr', kind: 'input', item: 'Desc_CopperSheet_C', rate: 10, link: { schema: 'cu', node: 'out' } }) },
}

let L = computeLinks({ cu: cuivre, pe: petrole, fe: fer })
const o = L.outputs['cu:out'].find(x => x.item === 'Desc_CopperSheet_C')!
check(Math.abs(o.got - 30) < 1e-6, `la sortie Cuivre reçoit 30 feuilles (${o.got})`)
check(o.asked === 25 && o.consumers.length === 2, 'Pétrole + Fer demandent 25')
check(L.inputs['pe:arr'].kind === 'ok', 'Pétrole : lien ok')
check(L.flows.length === 2, 'deux flèches dans la vue d\'ensemble')
const free = sourcesFor(L, { cu: cuivre, pe: petrole, fe: fer }, 'Desc_CopperSheet_C', 'pe')
check(free.length === 1 && Math.abs(free[0].left - 5) < 1e-6, 'il reste 5 feuilles libres')

fer.nodes!.arr.rate = 20
L = computeLinks({ cu: cuivre, pe: petrole, fe: fer })
check(L.inputs['pe:arr'].kind === 'short' && L.inputs['fe:arr'].kind === 'short', 'à 35 demandés pour 30 : les deux arrivées en rouge')
check(L.flows.every(f => f.short), 'flèches en rouge')

L = computeLinks({ pe: petrole, fe: fer })
check(L.inputs['pe:arr'].kind === 'broken', 'schéma Cuivre supprimé : lien cassé')
delete cuivre.nodes!.out
L = computeLinks({ cu: cuivre, pe: petrole })
const st = L.inputs['pe:arr']
check(st.kind === 'broken' && st.why === 'node', 'sortie supprimée : lien cassé')
console.log('Liens entre schémas : tout est bon.')
