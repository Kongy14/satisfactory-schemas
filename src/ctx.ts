import { createContext, useContext } from 'react'
import type { GameSettings, Lang } from './data/game'
import type { Solution } from './model/solver'
import type { SNode } from './model/types'

export interface AddRequest { from: string; item: string; dir: 'in' | 'out' }

export interface Ctx {
  lang: Lang
  settings: GameSettings
  sol: Solution
  nodes: Record<string, SNode>
  /** ports (node:item:dir) that already have a link */
  linked: Set<string>
  requestAdd: (r: AddRequest) => void
}

export const AppCtx = createContext<Ctx | null>(null)
export function useApp(): Ctx {
  const c = useContext(AppCtx)
  if (!c) throw new Error('AppCtx manquant')
  return c
}
