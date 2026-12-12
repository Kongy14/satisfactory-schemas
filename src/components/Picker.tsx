import { useMemo, useState } from 'react'
import {
  GAME, availableRecipes, buildingAvailable, buildingIcon, buildingName, fmt, itemIcon, itemName,
  recipeName, type GameSettings, type Lang,
} from '../data/game'
import { Icon } from './Icon'

export type Choice =
  | { type: 'recipe'; recipe: string }
  | { type: 'source'; building: string; item: string }
  | { type: 'input'; item: string; link?: { schema: string; node: string } }
  | { type: 'generator'; building: string; item: string }
  | { type: 'output' }

export interface PickRequest { item?: string; dir?: 'in' | 'out'; from?: string; replace?: string }

interface Option { key: string; section: string; choice: Choice; title: string; icon: string | null; detail?: React.ReactNode; search: string }

function Io({ list, lang }: { list: [string, number][]; lang: Lang }) {
  return (
    <span className="io">
      {list.map(([it, v]) => (
        <span key={it} className="io-it"><Icon src={itemIcon(it)} label={itemName(it, lang)} size={18} />{fmt(v)}</span>
      ))}
    </span>
  )
}

/** A Sortie of another schema that can feed an Arrivée */
export interface LinkOption { schema: string; schemaName: string; node: string; nodeName: string; item: string; left: number }

export function Picker({ req, settings, lang, onPick, onClose, linkOptions = [] }: {
  req: PickRequest; settings: GameSettings; lang: Lang; onPick: (c: Choice) => void; onClose: () => void; linkOptions?: LinkOption[]
}) {
  const [q, setQ] = useState('')
  const options = useMemo(() => {
    const out: Option[] = []
    const recs = availableRecipes(settings)
    const recipeOpt = (id: string, section: string): Option => {
      const r = GAME.recipes[id]
      return {
        key: 'r' + id, section, choice: { type: 'recipe', recipe: id },
        title: recipeName(id, lang), icon: buildingIcon(r.b),
        detail: <><span className="bname">{buildingName(r.b, lang)}</span><Io list={r.in} lang={lang} /><span className="arrow">→</span><Io list={r.out} lang={lang} /></>,
        search: (recipeName(id, lang) + ' ' + buildingName(r.b, lang) + ' ' + r.out.map(o => itemName(o[0], lang)).join(' ')).toLowerCase(),
      }
    }
    const extractors = Object.entries(GAME.buildings).filter(([id, b]) => b.kind === 'extractor' && buildingAvailable(id, settings))
    const generators = Object.entries(GAME.buildings).filter(([id, b]) => b.kind === 'generator' && buildingAvailable(id, settings))
    const sourceOpts = (item?: string) => {
      for (const [bid, b] of extractors) {
        for (const res of b.resources ?? []) {
          if (item && res !== item) continue
          if (!GAME.items[res]) continue
          out.push({
            key: 's' + bid + res, section: 'Ressource (extraction)', choice: { type: 'source', building: bid, item: res },
            title: `${itemName(res, lang)} · ${buildingName(bid, lang)}`, icon: buildingIcon(bid),
            detail: <span className="bname">{fmt(b.rate ?? 0)}/min par machine (gisement normal, 100 %)</span>,
            search: (itemName(res, lang) + ' ' + buildingName(bid, lang)).toLowerCase(),
          })
        }
      }
    }
    const genOpts = (item?: string) => {
      for (const [bid, g] of generators) {
        for (const [fuel, rate] of g.fuels ?? []) {
          if (item && fuel !== item) continue
          if (!GAME.items[fuel]) continue
          out.push({
            key: 'g' + bid + fuel, section: 'Générateur', choice: { type: 'generator', building: bid, item: fuel },
            title: `${buildingName(bid, lang)} · ${itemName(fuel, lang)}`, icon: buildingIcon(bid),
            detail: <span className="bname">{fmt(rate)}/min{g.water ? ` + ${g.water} eau` : ''} → {g.power} MW</span>,
            search: (buildingName(bid, lang) + ' ' + itemName(fuel, lang)).toLowerCase(),
          })
        }
      }
    }
    const item = req.item
    const linkOpts = (it?: string) => {
      for (const l of linkOptions) {
        if (it && l.item !== it) continue
        out.push({
          key: 'l' + l.schema + l.node + l.item, section: 'Depuis un autre schéma',
          choice: { type: 'input', item: l.item, link: { schema: l.schema, node: l.node } },
          title: `${itemName(l.item, lang)} depuis « ${l.schemaName} » · ${l.nodeName}`, icon: itemIcon(l.item),
          detail: <span className={'bname ' + (l.left > 1e-4 ? '' : 'bad-text')}>{l.left > 1e-4 ? `${fmt(l.left)}/min encore libres` : 'plus rien de libre'}</span>,
          search: ('schéma arrivée ' + l.schemaName + ' ' + itemName(l.item, lang)).toLowerCase(),
        })
      }
    }
    if (item && req.dir === 'out') {
      for (const id of recs) if (GAME.recipes[id].in.some(x => x[0] === item)) out.push(recipeOpt(id, 'Machines qui utilisent ' + itemName(item, lang)))
      genOpts(item)
      out.push({ key: 'out', section: 'Sortie', choice: { type: 'output' }, title: 'Sortie (stockage, autre usine, AWESOME Sink)', icon: null, search: 'sortie stockage sink' })
    } else if (item && req.dir === 'in') {
      linkOpts(item)
      for (const id of recs) if (GAME.recipes[id].out.some(x => x[0] === item)) out.push(recipeOpt(id, 'Machines qui produisent ' + itemName(item, lang)))
      sourceOpts(item)
      out.push({ key: 'in' + item, section: 'Arrivée', choice: { type: 'input', item }, title: `Arrivée de ${itemName(item, lang)} (vient d'ailleurs)`, icon: itemIcon(item), search: 'arrivée import' })
    } else {
      linkOpts()
      sourceOpts()
      for (const id of recs) out.push(recipeOpt(id, 'Machines'))
      genOpts()
      out.push({ key: 'out', section: 'Sortie', choice: { type: 'output' }, title: 'Sortie (stockage, autre usine, AWESOME Sink)', icon: null, search: 'sortie stockage sink' })
      for (const it of Object.keys(GAME.items)) {
        out.push({ key: 'in' + it, section: 'Arrivée (produit venant d\'ailleurs)', choice: { type: 'input', item: it }, title: `Arrivée de ${itemName(it, lang)}`, icon: itemIcon(it), search: ('arrivée ' + itemName(it, lang)).toLowerCase() })
      }
    }
    return req.replace ? out.filter(o => o.choice.type === 'recipe') : out
  }, [req, settings, lang, linkOptions])

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = options.filter(o => words.every(w => o.search.includes(w)))
  const generalNoSearch = !req.item && words.length === 0
  const visible = generalNoSearch ? shown.filter(o => !o.section.startsWith('Arrivée')) : shown
  const sections: [string, Option[]][] = []
  for (const o of visible.slice(0, 300)) {
    const last = sections[sections.length - 1]
    if (last && last[0] === o.section) last[1].push(o)
    else sections.push([o.section, [o]])
  }
  const title = req.replace ? 'Changer de recette' : req.item
    ? (req.dir === 'out' ? `Où envoyer : ${itemName(req.item, lang)} ?` : `D'où vient : ${itemName(req.item, lang)} ?`)
    : 'Ajouter au schéma'

  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal picker" onMouseDown={e => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="ghost" onClick={onClose}>Fermer</button>
        </div>
        <input autoFocus className="search" placeholder="Chercher (ex. plastique, raffinerie, pétrole)…" value={q} onChange={e => setQ(e.target.value)}
          onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && visible[0]) onPick(visible[0].choice) }} />
        {generalNoSearch && <p className="hint">Tape un nom pour trouver aussi les arrivées de produits venant d'ailleurs.</p>}
        <div className="pick-list">
          {sections.length === 0 && <p className="hint">Rien de disponible à cette étape. Vérifie l'étape et les recettes alternatives cochées.</p>}
          {sections.map(([name, opts]) => (
            <div key={name}>
              <h3>{name}</h3>
              {opts.map(o => (
                <button key={o.key} className="pick" onClick={() => onPick(o.choice)}>
                  <Icon src={o.icon} label={o.title} size={34} />
                  <span className="pick-main"><span className="pick-title">{o.title}</span><span className="pick-detail">{o.detail}</span></span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
