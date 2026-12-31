import type { OrderType, SpecialJobState } from './orderTypes'
import { todayISO } from './dates'

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  stitching: 'Stitching',
  alteration: 'Alteration',
  dry_clean: 'Dry Clean',
}

export const SPECIAL_STATE_LABELS: Record<SpecialJobState, string> = {
  none: 'Active',
  on_hold: 'On Hold',
  cancelled: 'Cancelled',
  rework: 'Rework',
}

export function isJobOverdue(params: {
  dueDate: string
  isTerminal: boolean
  specialState: SpecialJobState
  today?: string
}): boolean {
  if (params.isTerminal || params.specialState === 'cancelled') return false
  const today = params.today ?? todayISO()
  return params.dueDate < today
}

export function isBackwardStageMove(fromSortOrder: number, toSortOrder: number): boolean {
  return toSortOrder < fromSortOrder
}

export function getJobStatusBadge(params: {
  isOverdue: boolean
  specialState: SpecialJobState
  isTerminal: boolean
}): { label: string; variant: 'destructive' | 'warning' | 'success' | 'secondary' } | null {
  if (params.specialState === 'cancelled') return { label: 'Cancelled', variant: 'secondary' }
  if (params.specialState === 'on_hold') return { label: 'On Hold', variant: 'warning' }
  if (params.specialState === 'rework') return { label: 'Rework', variant: 'destructive' }
  if (params.isOverdue) return { label: 'Overdue', variant: 'destructive' }
  if (params.isTerminal) return { label: 'Delivered', variant: 'success' }
  return null
}
