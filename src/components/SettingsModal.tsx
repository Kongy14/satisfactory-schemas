import { useMemo, useState } from 'react'
import {
  GAME, alternateOffered, buildingName, fmt, itemIcon, itemName, recipeName, type GameSettings, type Lang,
} from '../data/game'
import { Icon } from './Icon'

export function SettingsModal({ settings, lang, onChange, onClose }: {
  settings: GameSettings; lang: Lang; onChange: (path: string, v: unknown) => void; onClose: () => void
}) {
  const [q, setQ] = useState('')
  const alts = useMemo(() => Object.keys(GAME.recipes).filter(id => alternateOffered(id, settings))
    .sort((a, b) => recipeName(a, lang).localeCompare(recipeName(b, lang))), [settings, lang])
  const trees = useMemo(() => {
    const t: Record<string, string[]> = {}
    for (const [id, m] of Object.entries(GAME.mam)) (t[m.tree] ??= []).push(id)
    return t
  }, [])
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = alts.filter(id => {
    const r = GAME.recipes[id]
    const s = (recipeName(id, lang) + ' ' + r.out.map(o => itemName(o[0], lang)).join(' ')).toLowerCase()
    return words.every(w => s.includes(w))
  })
  const checked = alts.filter(id => settings.alts[id]).length

  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal settings" onMouseDown={e => e.stopPropagation()}>
        <div className="modal-head">
          <h2>Recettes débloquées</h2>
          <button className="ghost" onClick={onClose}>Fermer</button>
        </div>
        <p className="hint">Ces réglages sont communs à toute la partie : ton ami voit les mêmes.</p>
        <div className="settings-cols">
          <section>
            <h3>Recettes alternatives (disques durs) · {checked} cochée(s)</h3>
            <input className="search" placeholder="Chercher…" value={q} onChange={e => setQ(e.target.value)} />
            <div className="alt-list">
              {shown.map(id => {
                const r = GAME.recipes[id]
                return (
                  <label key={id} className={'alt ' + (settings.alts[id] ? 'on' : '')}>
                    <input type="checkbox" checked={!!settings.alts[id]} onChange={e => onChange('settings/alts/' + id, e.target.checked ? true : null)} />
                    <span className="alt-main">
                      <span className="alt-name">{recipeName(id, lang)}</span>
                      <span className="alt-io">
                        <em>{buildingName(r.b, lang)}</em>
                        {r.in.map(([it, v]) => <span key={it}><Icon src={itemIcon(it)} label={itemName(it, lang)} size={16} />{fmt(v)}</span>)}
                        <b>→</b>
                        {r.out.map(([it, v]) => <span key={it}><Icon src={itemIcon(it)} label={itemName(it, lang)} size={16} />{fmt(v)}</span>)}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </section>
          <section>
            <h3>Recherches MAM faites</h3>
            {Object.entries(trees).map(([tree, ids]) => (
              <div key={tree} className="mam-tree">
                <div className="mam-head">
                  <strong>{tree}</strong>
                  <button className="ghost small" onClick={() => ids.forEach(id => onChange('settings/mam/' + id, true))}>Tout</button>
                  <button className="ghost small" onClick={() => ids.forEach(id => onChange('settings/mam/' + id, null))}>Rien</button>
                </div>
                {ids.map(id => (
                  <label key={id} className="mam">
                    <input type="checkbox" checked={!!settings.mam[id]} onChange={e => onChange('settings/mam/' + id, e.target.checked ? true : null)} />
                    {GAME.mam[id].en}
                  </label>
                ))}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  )
}
