import { useEffect, useMemo, useState } from 'react'
import {
  GAME, buildingIcon, buildingName, fmt, itemIcon, itemName, recipeAvailable, recipeName,
  type GameSettings, type Lang,
} from '../data/game'
import { plan, producibleItems, recipesFor, type Plan, type Target } from '../model/planner'
import { Icon } from './Icon'

export interface SourceOpt { schema: string; schemaName: string; node: string; nodeName: string; left: number }

interface Saved { targets: Target[]; choice: Record<string, string>; have: string[]; noLink: string[] }
const KEY = 'planner'
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (s && Array.isArray(s.targets)) return { choice: {}, have: [], noLink: [], ...s }
  } catch { /* ignore */ }
  return { targets: [], choice: {}, have: [], noLink: [] }
}

const KIND = { resource: 'à extraire', have: 'tu l\'as déjà', norecipe: 'à récolter ou trouver', loop: 'boucle de recettes : à fournir' } as const

export function ProduceModal({ settings, lang, sources, onCreate, onClose }: {
  settings: GameSettings; lang: Lang
  /** Sorties of other schemas, by item */
  sources: (item: string) => SourceOpt[]
  onCreate: (p: Plan, targets: Target[], links: Record<string, { schema: string; node: string }>, where: 'here' | 'new') => void
  onClose: () => void
}) {
  const [st, setSt] = useState<Saved>(load)
  const [q, setQ] = useState('')
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(st)) } catch { /* quota */ } }, [st])

  const all = useMemo(() => producibleItems().map(id => ({ id, name: itemName(id, lang) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr')), [lang])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length ? all.filter(x => words.every(w => x.name.toLowerCase().includes(w) || GAME.items[x.id].en.toLowerCase().includes(w))).slice(0, 8) : []

  const have = useMemo(() => new Set(st.have), [st.have])
  const p = useMemo(() => plan(st.targets, settings, st.choice, have), [st.targets, settings, st.choice, have])

  const setTargets = (targets: Target[]) => setSt(s => ({ ...s, targets }))
  const addTarget = (item: string) => {
    if (!st.targets.some(t => t.item === item)) setTargets([...st.targets, { item, rate: 10 }])
    setQ('')
  }
  const toggleHave = (item: string, on: boolean) =>
    setSt(s => ({ ...s, have: on ? [...new Set([...s.have, item])] : s.have.filter(x => x !== item) }))
  const toggleLink = (item: string, on: boolean) =>
    setSt(s => ({ ...s, noLink: on ? s.noLink.filter(x => x !== item) : [...new Set([...s.noLink, item])] }))

  const linkFor = (item: string): SourceOpt | undefined =>
    sources(item).sort((a, b) => b.left - a.left)[0]
  const links = () => {
    const l: Record<string, { schema: string; node: string }> = {}
    for (const i of p.inputs) {
      const s = i.kind === 'have' && !st.noLink.includes(i.item) ? linkFor(i.item) : undefined
      if (s) l[i.item] = { schema: s.schema, node: s.node }
    }
    return l
  }

  const ready = p.steps.length + p.inputs.length > 0
  const steps = [...p.steps].sort((a, b) => a.depth - b.depth)
  const locked = p.steps.filter(s => s.locked)
  const buildingsTotal = Object.values(p.buildings).reduce((a, b) => a + b, 0)

  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal produce" onMouseDown={e => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Je veux produire…</h2>
          <button className="ghost" onClick={onClose}>Fermer</button>
        </div>

        <div className="targets">
          {st.targets.map((t, i) => (
            <div key={t.item} className="target">
              <Icon src={itemIcon(t.item)} label={itemName(t.item, lang)} size={30} />
              <span className="t-name">{itemName(t.item, lang)}</span>
              <span className="num">
                <input type="number" min={0} step="any" value={t.rate}
                  onChange={e => { const v = parseFloat(e.target.value.replace(',', '.')); setTargets(st.targets.map((x, j) => j === i ? { ...x, rate: isNaN(v) ? 0 : Math.max(0, v) } : x)) }} />
                <em>/min</em>
              </span>
              <button className="ghost small" title="Retirer" onClick={() => setTargets(st.targets.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <div className="target-add">
            <input autoFocus={!st.targets.length} className="search" placeholder={st.targets.length ? '+ Ajouter un autre produit…' : 'Quel produit ? (ex. placage intelligent, ordinateur, plastique)'}
              value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && found[0]) addTarget(found[0].id); if (e.key === 'Escape') { if (q) setQ(''); else onClose() } }} />
            {found.length > 0 && (
              <div className="suggest">
                {found.map(f => (
                  <button key={f.id} className="pick" onClick={() => addTarget(f.id)}>
                    <Icon src={itemIcon(f.id)} label={f.name} size={26} /><span className="pick-title">{f.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {!st.targets.length && <p className="hint">Choisis un ou plusieurs produits et leur débit : le site calcule toute la chaîne jusqu'aux ressources, puis peut créer les cases.</p>}

        {ready && (
          <div className="plan">
            <section className="need">
              <h3>Il te faut</h3>
              <div className="need-grid">
                {p.inputs.map(i => {
                  const src = i.kind === 'have' ? linkFor(i.item) : undefined
                  return (
                    <div key={i.item} className={'need-card k-' + i.kind}>
                      <Icon src={itemIcon(i.item)} label={itemName(i.item, lang)} size={34} />
                      <div>
                        <div className="need-rate">{fmt(i.rate, 2)}<small>/min</small></div>
                        <div className="need-name">{itemName(i.item, lang)}</div>
                        <div className="need-kind">
                          {i.extractor
                            ? <>≈ {i.extractor.count} × {buildingName(i.extractor.building, lang)} <small>(gisement normal, 100 %)</small></>
                            : KIND[i.kind]}
                        </div>
                        {src && (
                          <label className="need-link">
                            <input type="checkbox" checked={!st.noLink.includes(i.item)} onChange={e => toggleLink(i.item, e.target.checked)} />
                            pris dans « {src.schemaName} » · {src.nodeName} <small>({fmt(src.left)} libres)</small>
                          </label>
                        )}
                        {i.kind === 'have' && <button className="ghost small" onClick={() => toggleHave(i.item, false)}>Le fabriquer aussi</button>}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="totals">
              <div><span>Électricité</span><strong>{fmt(p.power, 1)} MW</strong><small>hors extraction</small></div>
              <div><span>Bâtiments</span><strong>{buildingsTotal}</strong>
                <span className="bicons">{Object.entries(p.buildings).sort((a, b) => b[1] - a[1]).map(([b, c]) => (
                  <span key={b} title={buildingName(b, lang)}><Icon src={buildingIcon(b)} label={buildingName(b, lang)} size={20} />{c}</span>
                ))}</span>
              </div>
              {p.surplus.length > 0 && (
                <div className="surplus"><span>En trop (sous-produits)</span>
                  {p.surplus.map(([it, v]) => <span key={it} className="io-it"><Icon src={itemIcon(it)} label={itemName(it, lang)} size={18} />{fmt(v)} {itemName(it, lang)}</span>)}
                </div>
              )}
            </section>
            {locked.length > 0 && <p className="bad-text">{locked.length} recette(s) pas encore débloquée(s) à l'étape {settings.tier} : choisis-en une autre ou coche « je l'ai déjà ».</p>}

            <section>
              <h3>Étapes</h3>
              <table className="steps">
                <thead><tr><th>Produit</th><th>Débit</th><th>Machines</th><th>Recette</th><th title="La chaîne s'arrête à ce produit : il arrive d'ailleurs">Je l'ai déjà</th></tr></thead>
                <tbody>
                  {steps.map(s => {
                    const options = recipesFor(s.item, settings).filter(r => r === s.recipe || recipeAvailable(r, settings))
                    return (
                      <tr key={s.item} className={s.locked ? 'locked' : ''}>
                        <td><span className="cell-it"><Icon src={itemIcon(s.item)} label={itemName(s.item, lang)} size={24} />{itemName(s.item, lang)}</span></td>
                        <td className="r">{fmt(s.rate, 2)}/min</td>
                        <td><span className="cell-it"><Icon src={buildingIcon(s.building)} label={buildingName(s.building, lang)} size={24} />
                          <strong>{s.built}</strong>&nbsp;× {buildingName(s.building, lang)} <small>à {fmt(s.clock, 1)} %</small></span></td>
                        <td>
                          {options.length > 1 ? (
                            <select value={s.recipe} onChange={e => setSt(x => ({ ...x, choice: { ...x.choice, [s.item]: e.target.value } }))}>
                              {options.map(r => <option key={r} value={r}>{recipeName(r, lang)}{GAME.recipes[r].alt ? ' (alt.)' : ''}{recipeAvailable(r, settings) ? '' : ' — non débloquée'}</option>)}
                            </select>
                          ) : <span>{recipeName(s.recipe, lang)}{s.locked ? ' — non débloquée' : ''}</span>}
                        </td>
                        <td className="c">{st.targets.some(t => t.item === s.item) ? '' : <input type="checkbox" checked={false} onChange={() => toggleHave(s.item, true)} />}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="hint">Le nombre de machines est arrondi au-dessus ; l'horloge indiquée les fait tourner juste ce qu'il faut. Pour proposer une recette alternative, coche-la d'abord dans « Recettes débloquées ».</p>
            </section>

            <div className="btns produce-actions">
              <button className="primary" onClick={() => onCreate(p, st.targets, links(), 'new')}>Créer un nouveau schéma</button>
              <button onClick={() => onCreate(p, st.targets, links(), 'here')}>Ajouter à ce schéma</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
