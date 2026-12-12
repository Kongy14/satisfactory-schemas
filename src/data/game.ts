import raw from './game.json'

export type Lang = 'fr' | 'en'

export interface ItemDef { en: string; fr: string; liq: boolean; icon: string; energy: number }
export type Unlock =
  | { k: 'm'; tier: number }
  | { k: 'mam'; id: string }
  | { k: 'alt'; tier: number; mam: string[] }
export interface RecipeDef {
  en: string; fr: string; alt: boolean; b: string
  in: [string, number][]; out: [string, number][]
  unlock: Unlock[]
}
export interface BuildingDef {
  en: string; fr: string; icon: string; power: number; tier: number | null
  kind: 'machine' | 'extractor' | 'generator'
  rate?: number; resources?: string[]; purity?: boolean
  fuels?: [string, number][]; water?: number
}
export interface MamDef { en: string; tree: string }
export interface Logistic { mk: number; rate: number; tier: number | null }

interface Game {
  source: string
  items: Record<string, ItemDef>
  buildings: Record<string, BuildingDef>
  recipes: Record<string, RecipeDef>
  mam: Record<string, MamDef>
  belts: Logistic[]
  pipes: Logistic[]
  milestones: Record<string, string[]>
}

export const GAME = raw as unknown as Game

export const POWER_EXP = 1.321928

export interface GameSettings {
  tier: number
  alts: Record<string, boolean>
  mam: Record<string, boolean>
}

export const DEFAULT_SETTINGS: GameSettings = {
  tier: 6,
  alts: {},
  // Caterium, quartz et soufre : arbres MAM les plus courants à l'étape 6
  mam: Object.fromEntries(
    Object.entries(GAME.mam)
      .filter(([, m]) => ['Caterium', 'Quartz', 'Soufre'].includes(m.tree))
      .map(([id]) => [id, true]),
  ),
}

export function itemName(id: string, lang: Lang): string {
  const it = GAME.items[id]
  return it ? it[lang] : id
}
export function buildingName(id: string, lang: Lang): string {
  const b = GAME.buildings[id]
  return b ? b[lang] : id
}
export function recipeName(id: string, lang: Lang): string {
  const r = GAME.recipes[id]
  return r ? r[lang] : id
}

const WIKI = 'https://satisfactory.wiki.gg/images/'
/** 64 px thumbnail on the wiki; `path` is "a/ab/File_name.png". */
function wikiThumb(path: string): string {
  const file = path.split('/').pop()!
  return `${WIKI}thumb/${path.split('/').map(encodeURIComponent).join('/')}/64px-${encodeURIComponent(file)}`
}
export function wikiFull(thumbUrl: string): string {
  return thumbUrl.replace('/thumb/', '/').replace(/\/64px-[^/]+$/, '')
}
export function itemIcon(id: string): string | null {
  const it = GAME.items[id]
  return it ? wikiThumb(it.icon) : null
}
export function buildingIcon(id: string): string | null {
  const b = GAME.buildings[id]
  return b ? wikiThumb(b.icon) : null
}

export function buildingAvailable(id: string, s: GameSettings): boolean {
  const b = GAME.buildings[id]
  return !!b && b.tier !== null && b.tier <= s.tier
}

/** An alternate recipe the players could have found at this stage (hard drive). */
export function alternateOffered(id: string, s: GameSettings): boolean {
  const r = GAME.recipes[id]
  if (!r || !r.alt || !buildingAvailable(r.b, s)) return false
  return r.unlock.some(u => u.k === 'alt' && u.tier <= s.tier && u.mam.every(m => s.mam[m]))
}

export function recipeAvailable(id: string, s: GameSettings): boolean {
  const r = GAME.recipes[id]
  if (!r || !buildingAvailable(r.b, s)) return false
  if (r.alt) return alternateOffered(id, s) && !!s.alts[id]
  if (r.unlock.length === 0) return true
  return r.unlock.some(u =>
    (u.k === 'm' && u.tier <= s.tier) || (u.k === 'mam' && !!s.mam[u.id]),
  )
}

export function availableRecipes(s: GameSettings): string[] {
  return Object.keys(GAME.recipes).filter(id => recipeAvailable(id, s))
}

export const PURITY = { impure: 0.5, normal: 1, pure: 2 } as const
export type Purity = keyof typeof PURITY

export function isLiquid(item: string): boolean {
  return !!GAME.items[item]?.liq
}

/** Smallest unlocked belt or pipe that carries `rate`, or null if none does. */
export function transportFor(item: string, rate: number, s: GameSettings) {
  const list = (isLiquid(item) ? GAME.pipes : GAME.belts).filter(l => l.tier !== null && l.tier <= s.tier)
  const best = list.find(l => l.rate + 1e-6 >= rate)
  const max = list[list.length - 1]
  return { kind: isLiquid(item) ? 'pipe' : 'belt', best: best ?? null, max: max ?? null }
}

export function fmt(n: number, digits = 1): string {
  if (!isFinite(n)) return '∞'
  const r = Math.round(n * 10 ** digits) / 10 ** digits
  return r.toLocaleString('fr-FR', { maximumFractionDigits: digits })
}
