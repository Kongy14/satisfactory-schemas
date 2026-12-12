import type { Purity } from '../data/game'

export type NodeKind = 'source' | 'input' | 'machine' | 'generator' | 'output'

export interface SNode {
  id: string
  kind: NodeKind
  x: number
  y: number
  /** extractor (source), generator or nothing */
  building?: string
  /** resource (source), imported item (input) or fuel (generator) */
  item?: string
  purity?: Purity
  recipe?: string
  /** auto: size to what arrives; manual: fixed count at clock */
  mode?: 'auto' | 'manual'
  count?: number
  /** percent, 1 to 250 */
  clock?: number
  /** per minute, for input nodes */
  rate?: number
  label?: string
  note?: string
  /** input only: takes its product from a Sortie of another schema */
  link?: { schema: string; node: string } | null
}

export interface SEdge {
  id: string
  source: string
  target: string
  item: string
  /** fixed flow per minute on this link, otherwise shared equally */
  fixed?: number | null
}

export interface Schema {
  id: string
  name: string
  createdAt: number
  order?: number
  /** position of the schema in the overview */
  ox?: number
  oy?: number
  nodes?: Record<string, SNode>
  edges?: Record<string, SEdge>
}

export interface Presence {
  name: string
  color: string
  schema?: string
  ts: number
}
