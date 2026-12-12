import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from '@xyflow/react'
import { memo } from 'react'
import { fmt, isLiquid, itemIcon, itemName, transportFor } from '../data/game'
import { useApp } from '../ctx'
import { Icon } from './Icon'

export type FEdge = Edge<{ item: string; fixed?: number | null }>

export const FlowEdge = memo(function FlowEdge(p: EdgeProps<FEdge>) {
  const { lang, settings, sol } = useApp()
  const item = p.data?.item ?? ''
  const flow = sol.flows[p.id] ?? 0
  const [path, lx, ly] = getSmoothStepPath({
    sourceX: p.sourceX, sourceY: p.sourceY, targetX: p.targetX, targetY: p.targetY,
    sourcePosition: p.sourcePosition, targetPosition: p.targetPosition, borderRadius: 14,
  })
  const t = transportFor(item, flow, settings)
  const over = flow > 1e-6 && !t.best
  const liq = isLiquid(item)
  const cls = ['flow', liq ? 'liq' : 'solid', over ? 'over' : '', flow < 1e-6 ? 'idle' : '', p.selected ? 'sel' : ''].join(' ')
  const label = t.best
    ? `${t.kind === 'pipe' ? 'Tuyau' : 'Tapis'} Mk${t.best.mk}`
    : t.max ? `> ${t.kind === 'pipe' ? 'tuyau' : 'tapis'} Mk${t.max.mk} (${t.max.rate})` : 'non débloqué'
  return (
    <>
      <BaseEdge id={p.id} path={path} className={cls} interactionWidth={18} />
      <EdgeLabelRenderer>
        <div className={'edge-label ' + cls} style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}>
          <Icon src={itemIcon(item)} label={itemName(item, lang)} size={18} />
          <strong>{fmt(flow)}</strong>
          <span className="tp">{p.data?.fixed != null ? 'fixé · ' : ''}{label}</span>
        </div>
      </EdgeLabelRenderer>
    </>
  )
})

export const edgeTypes = { flow: FlowEdge }
