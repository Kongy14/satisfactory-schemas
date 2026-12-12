import {
  GAME, buildingAvailable, buildingIcon, buildingName, fmt, itemIcon, itemName, recipeName,
  transportFor, type GameSettings, type Lang, type Purity,
} from '../data/game'
import type { SEdge, SNode } from '../model/types'
import { shortages, type Solution, type Summary } from '../model/solver'
import { Icon } from './Icon'
import { useApp } from '../ctx'
import { key, outputName, sourcesFor } from '../model/links'
import { useState } from 'react'

interface Props {
  lang: Lang
  settings: GameSettings
  sol: Solution
  summary: Summary
  node?: SNode
  edge?: SEdge
  patchNode: (id: string, p: Partial<SNode>) => void
  patchEdge: (id: string, p: Partial<SEdge>) => void
  remove: () => void
  copy: () => void
  /** number of selected boxes when more than one */
  multi: number
  changeRecipe: (nodeId: string) => void
}

function Num({ label, value, onChange, min = 0, max, step = 1, suffix }: {
  label: string; value: number | undefined; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="num">
        <input type="number" value={value ?? ''} min={min} max={max} step={step}
          onChange={e => { const v = parseFloat(e.target.value.replace(',', '.')); if (!isNaN(v)) onChange(Math.max(min, max != null ? Math.min(max, v) : v)) }} />
        {suffix && <em>{suffix}</em>}
      </span>
    </label>
  )
}

function Mode({ n, patch }: { n: SNode; patch: (p: Partial<SNode>) => void }) {
  return (
    <div className="seg">
      <button className={n.mode !== 'manual' ? 'on' : ''} onClick={() => patch({ mode: 'auto' })}>Ajusté à ce qui arrive</button>
      <button className={n.mode === 'manual' ? 'on' : ''} onClick={() => patch({ mode: 'manual', count: n.count ?? 1, clock: n.clock ?? 100 })}>Nombre fixé</button>
    </div>
  )
}

function ItemList({ title, data, lang, cls }: { title: string; data: Record<string, number>; lang: Lang; cls?: string }) {
  const rows = Object.entries(data).sort((a, b) => b[1] - a[1])
  if (!rows.length) return null
  return (
    <div className={'sum-block ' + (cls ?? '')}>
      <h4>{title}</h4>
      {rows.map(([it, v]) => (
        <div key={it} className="sum-row"><Icon src={itemIcon(it)} label={itemName(it, lang)} size={20} /><span>{itemName(it, lang)}</span><strong>{fmt(v)}/min</strong></div>
      ))}
    </div>
  )
}

export function SummaryPanel({ summary: s, lang }: { summary: Summary; lang: Lang }) {
  const net = s.gen - s.power
  return (
    <div className="inspector">
      <h3>Bilan du schéma</h3>
      <div className="power">
        <div><span>Consommé</span><strong>{fmt(s.power, 0)} MW</strong></div>
        <div><span>Produit</span><strong>{fmt(s.gen, 0)} MW</strong></div>
        <div className={net >= 0 ? 'pos' : 'neg'}><span>Net</span><strong>{fmt(net, 0)} MW</strong></div>
      </div>
      {Object.keys(s.buildings).length > 0 && (
        <div className="sum-block">
          <h4>Bâtiments à construire</h4>
          {Object.entries(s.buildings).sort((a, b) => b[1] - a[1]).map(([b, c]) => (
            <div key={b} className="sum-row"><Icon src={buildingIcon(b)} label={buildingName(b, lang)} size={20} /><span>{buildingName(b, lang)}</span><strong>{c}</strong></div>
          ))}
        </div>
      )}
      <ItemList title="Ce qui entre" data={s.inputs} lang={lang} />
      <ItemList title="Ce qui sort" data={s.outputs} lang={lang} cls="good" />
      <ItemList title="Produits sans destination" data={s.loose} lang={lang} cls="bad" />
      <ItemList title="Arrive mais n'est pas consommé" data={s.excess} lang={lang} cls="warn" />
      <ItemList title="Manque (machines en nombre fixé)" data={s.short} lang={lang} cls="bad" />
      {s.unbounded > 0 && <p className="bad-text">{s.unbounded} machine(s) dans une boucle sans entrée.</p>}
      <p className="hint">Clique sur une case ou une flèche pour la régler. Les « + » ajoutent la machine suivante ou précédente.</p>
    </div>
  )
}

export function Inspector(p: Props) {
  const { lang, settings, sol, node: n, edge: e } = p
  if (e) {
    const flow = sol.flows[e.id] ?? 0
    const t = transportFor(e.item, flow, settings)
    return (
      <div className="inspector">
        <h3><Icon src={itemIcon(e.item)} label={itemName(e.item, lang)} size={26} /> {itemName(e.item, lang)}</h3>
        <div className="big">{fmt(flow)} <small>/min</small></div>
        <p>{t.best ? `${t.kind === 'pipe' ? 'Tuyau' : 'Tapis'} Mk${t.best.mk} suffit (${t.best.rate}/min).`
          : t.max ? `Trop pour un seul ${t.kind === 'pipe' ? 'tuyau' : 'tapis'} Mk${t.max.mk} (${t.max.rate}/min) : prévois ${Math.ceil(flow / t.max.rate)} lignes.` : 'Pas encore débloqué à cette étape.'}</p>
        <label className="field">
          <span>Débit fixé sur ce lien</span>
          <span className="num">
            <input type="number" placeholder="partage automatique" value={e.fixed ?? ''} min={0}
              onChange={ev => { const v = ev.target.value.trim(); p.patchEdge(e.id, { fixed: v === '' ? null : Math.max(0, parseFloat(v.replace(',', '.')) || 0) }) }} />
            <em>/min</em>
          </span>
        </label>
        <p className="hint">Vide : le produit est partagé selon ce que chaque machine peut consommer. Remplis-le pour imposer un débit sur ce lien.</p>
        <button className="danger" onClick={p.remove}>Supprimer le lien</button>
      </div>
    )
  }
  if (p.multi > 1) {
    return (
      <div className="inspector">
        <h3>{p.multi} cases sélectionnées</h3>
        <button onClick={p.copy}>Copier (Ctrl+C)</button>
        <p className="hint">Les liens entre ces cases sont copiés avec elles. Colle avec Ctrl+V, ici ou dans un autre schéma.</p>
        <button className="danger" onClick={p.remove}>Supprimer ces cases</button>
      </div>
    )
  }
  if (!n) return <SummaryPanel summary={p.summary} lang={lang} />
  const r = sol.nodes[n.id]
  const patch = (q: Partial<SNode>) => p.patchNode(n.id, q)
  const b = n.building ? GAME.buildings[n.building] : undefined
  return (
    <div className="inspector">
      {n.kind === 'machine' && n.recipe && (
        <>
          <h3><Icon src={buildingIcon(GAME.recipes[n.recipe].b)} label="" size={30} /> {recipeName(n.recipe, lang)}</h3>
          <p className="sub">{buildingName(GAME.recipes[n.recipe].b, lang)}</p>
          <button onClick={() => p.changeRecipe(n.id)}>Changer de recette…</button>
          <Mode n={n} patch={patch} />
          {n.mode === 'manual' && <>
            <Num label="Nombre de machines" value={n.count} onChange={v => patch({ count: Math.round(v) })} min={0} />
            <Num label="Horloge" value={n.clock} onChange={v => patch({ clock: v })} min={1} max={250} suffix="%" />
          </>}
        </>
      )}
      {n.kind === 'generator' && b && (
        <>
          <h3><Icon src={buildingIcon(n.building!)} label="" size={30} /> {buildingName(n.building!, lang)}</h3>
          <label className="field"><span>Carburant</span>
            <select value={n.item} onChange={ev => patch({ item: ev.target.value })}>
              {(b.fuels ?? []).filter(([f]) => GAME.items[f]).map(([f]) => <option key={f} value={f}>{itemName(f, lang)}</option>)}
            </select>
          </label>
          <Mode n={n} patch={patch} />
          {n.mode === 'manual' && <>
            <Num label="Nombre de générateurs" value={n.count} onChange={v => patch({ count: Math.round(v) })} />
            <Num label="Horloge" value={n.clock} onChange={v => patch({ clock: v })} min={1} max={250} suffix="%" />
          </>}
        </>
      )}
      {n.kind === 'source' && b && (
        <>
          <h3><Icon src={buildingIcon(n.building!)} label="" size={30} /> {itemName(n.item!, lang)}</h3>
          <label className="field"><span>Extracteur</span>
            <select value={n.building} onChange={ev => patch({ building: ev.target.value })}>
              {Object.entries(GAME.buildings).filter(([id, x]) => x.kind === 'extractor' && x.resources?.includes(n.item!) && buildingAvailable(id, settings))
                .map(([id]) => <option key={id} value={id}>{buildingName(id, lang)}</option>)}
            </select>
          </label>
          {b.purity && (
            <div className="seg">
              {(['impure', 'normal', 'pure'] as Purity[]).map(pu => (
                <button key={pu} className={(n.purity ?? 'normal') === pu ? 'on' : ''} onClick={() => patch({ purity: pu })}>
                  {{ impure: 'Impur', normal: 'Normal', pure: 'Pur' }[pu]}
                </button>
              ))}
            </div>
          )}
          <Num label="Nombre d'extracteurs" value={n.count} onChange={v => patch({ count: Math.round(v) })} />
          <Num label="Horloge" value={n.clock} onChange={v => patch({ clock: v })} min={1} max={250} suffix="%" />
          <p className="hint">250 % = 3 éclats de surcadençage par machine.</p>
        </>
      )}
      {n.kind === 'input' && <InputFields key={n.id} n={n} patch={patch} />}
      {n.kind === 'output' && (
        <>
          <h3>Sortie</h3>
          <label className="field"><span>Nom</span><input value={n.label ?? ''} placeholder="ex. stockage central" onChange={ev => patch({ label: ev.target.value })} /></label>
          <p className="hint">Un autre schéma peut se servir ici : ajoute-y une Arrivée et choisis « D'un autre schéma ». Donne un nom à la sortie pour la retrouver facilement.</p>
        </>
      )}
      {r && (n.kind === 'machine' || n.kind === 'generator') && (
        <div className="facts">
          <div><span>À construire</span><strong>{r.built}</strong></div>
          <div><span>Horloge de chaque machine</span><strong>{fmt(r.clock, 2)} %</strong></div>
          <div><span>Équivalent à 100 %</span><strong>{fmt(r.f, 3)}</strong></div>
          {n.kind === 'machine' ? <div><span>Électricité</span><strong>{fmt(r.power)} MW</strong></div>
            : <div><span>Produit</span><strong>{fmt(r.gen, 0)} MW</strong></div>}
          {shortages(n, r).map(s => <div key={s.item} className="neg"><span>Manque {itemName(s.item, lang)}</span><strong>{fmt(s.missing)}/min</strong></div>)}
        </div>
      )}
      <label className="field"><span>Note</span><textarea rows={3} value={n.note ?? ''} onChange={ev => patch({ note: ev.target.value })} placeholder="ex. à côté du puits nord" /></label>
      <div className="btns">
        <button onClick={p.copy}>Copier (Ctrl+C)</button>
        <button className="danger" onClick={p.remove}>Supprimer cette case</button>
      </div>
    </div>
  )
}

function InputFields({ n, patch }: { n: SNode; patch: (p: Partial<SNode>) => void }) {
  const { lang, cur, schemas, links, goTo } = useApp()
  const [want, setWant] = useState(!!n.link)
  const linked = !!n.link || want
  const others = Object.values(schemas).filter(s => s.id !== cur)
    .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt))
  const outsOf = (sid: string) => Object.values(schemas[sid]?.nodes ?? {}).filter(x => x.kind === 'output').sort((a, b) => a.y - b.y || a.x - b.x)

  const pickSchema = (sid: string) => {
    const outs = outsOf(sid)
    const withItem = outs.find(o => links.outputs[key(sid, o.id)]?.some(x => x.item === n.item))
    const o = withItem ?? outs[0]
    patch({ link: o ? { schema: sid, node: o.id } : { schema: sid, node: '' } })
  }
  const toLinked = () => {
    setWant(true)
    if (n.link) return
    const best = sourcesFor(links, schemas, n.item, cur).sort((a, b) => b.left - a.left)[0]
    if (best) patch({ link: { schema: best.schema, node: best.node } })
    else if (others[0]) pickSchema(others[0].id)
  }

  const link = n.link
  const items = link ? (links.outputs[key(link.schema, link.node)] ?? []) : []
  const here = items.find(x => x.item === n.item)
  const st = link && cur ? links.inputs[key(cur, n.id)] : undefined
  const mine = Math.max(0, n.rate ?? 0)
  const takenByOthers = here ? here.asked - mine : 0
  const free = here ? here.got - takenByOthers : 0

  return (
    <>
      <h3><Icon src={itemIcon(n.item!)} label="" size={30} /> Arrivée de {itemName(n.item!, lang)}</h3>
      <div className="seg">
        <button className={!linked ? 'on' : ''} onClick={() => { setWant(false); patch({ link: null }) }}>D'ailleurs</button>
        <button className={linked ? 'on' : ''} onClick={toLinked}>D'un autre schéma</button>
      </div>
      {linked && others.length === 0 && <p className="hint">Crée d'abord un autre schéma avec une Sortie.</p>}
      {linked && others.length > 0 && (
        <>
          <label className="field"><span>Schéma source</span>
            <select value={link?.schema ?? ''} onChange={ev => pickSchema(ev.target.value)}>
              {!link && <option value="">Choisir…</option>}
              {others.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              {link && !schemas[link.schema] && <option value={link.schema}>(schéma supprimé)</option>}
            </select>
          </label>
          {link && schemas[link.schema] && (
            outsOf(link.schema).length === 0
              ? <p className="bad-text">« {schemas[link.schema].name} » n'a pas de Sortie. Ajoutes-en une au bout de la ligne qui produit.</p>
              : <label className="field"><span>Sortie</span>
                <select value={link.node} onChange={ev => patch({ link: { schema: link.schema, node: ev.target.value } })}>
                  {!outsOf(link.schema).some(o => o.id === link.node) && <option value={link.node}>(sortie supprimée)</option>}
                  {outsOf(link.schema).map(o => <option key={o.id} value={o.id}>{outputName(o, schemas[link.schema])}</option>)}
                </select>
              </label>
          )}
          {link && items.length > 0 && (
            <label className="field"><span>Produit</span>
              <select value={n.item} onChange={ev => patch({ item: ev.target.value })}>
                {!items.some(x => x.item === n.item) && <option value={n.item}>{itemName(n.item!, lang)} (n'arrive pas à cette sortie)</option>}
                {items.map(x => <option key={x.item} value={x.item}>{itemName(x.item, lang)} · {fmt(x.got)}/min</option>)}
              </select>
            </label>
          )}
          <Num label="Débit voulu" value={n.rate} onChange={v => patch({ rate: v })} suffix="/min" />
          {link && here && (
            <div className="facts">
              <div><span>Produit à cette sortie</span><strong>{fmt(here.got)}/min</strong></div>
              {takenByOthers > 1e-4 && <div><span>Déjà pris par d'autres schémas</span><strong>{fmt(takenByOthers)}/min</strong></div>}
              <div className={free - mine < -1e-4 ? 'neg' : ''}><span>Encore libre pour toi</span><strong>{fmt(Math.max(0, free))}/min</strong></div>
            </div>
          )}
          {st?.kind === 'short' && <p className="bad-text">Tu demandes plus que ce qui reste. Baisse le débit ou augmente la production dans « {schemas[link!.schema]?.name} ».</p>}
          {st?.kind === 'broken' && <p className="bad-text">Lien cassé : choisis une autre source ou repasse en « D'ailleurs ».</p>}
          <div className="btns">
            {link && here && free > 1e-4 && Math.abs(free - mine) > 1e-4 && (
              <button onClick={() => patch({ rate: Math.round(free * 1000) / 1000 })}>Prendre tout ce qui reste ({fmt(free)}/min)</button>
            )}
            {link && schemas[link.schema] && <button onClick={() => goTo(link.schema, link.node)}>Ouvrir « {schemas[link.schema].name} » ↗</button>}
          </div>
          <p className="hint">Chaque schéma est calculé séparément : le débit voulu est ce que ce schéma reçoit. La Sortie source affiche qui se sert chez elle et passe en rouge si elle ne suffit pas.</p>
        </>
      )}
      <label className="field"><span>Nom</span><input value={n.label ?? ''} placeholder={linked ? 'facultatif' : 'ex. train depuis la base'} onChange={ev => patch({ label: ev.target.value })} /></label>
      {!linked && <Num label="Débit" value={n.rate} onChange={v => patch({ rate: v })} suffix="/min" />}
    </>
  )
}
