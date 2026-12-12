import { createContext, useContext } from 'react'
import type { GameSettings, Lang } from './data/game'
import type { Solution } from './model/solver'
import type { Schema, SNode } from './model/types'
import type { Links } from './model/links'

export interface AddRequest { from: string; item: string; dir: 'in' | 'out' }

export interface Ctx {
  lang: Lang
  settings: GameSettings
  sol: Solution
  nodes: Record<string, SNode>
  /** ports (node:item:dir) that already have a link */
  linked: Set<string>
  requestAdd: (r: AddRequest) => void
  /** current schema id */
  cur: string | null
  schemas: Record<string, Schema>
  links: Links
  /** open a schema, optionally centred on one box */
  goTo: (schema: string, node?: string) => void
}

export const AppCtx = createContext<Ctx | null>(null)
export function useApp(): Ctx {
  const c = useContext(AppCtx)
  if (!c) throw new Error('AppCtx manquant')
  return c
}
