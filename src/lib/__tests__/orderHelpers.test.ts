import { describe, expect, it } from 'vitest'
import { getJobStatusBadge, isBackwardStageMove, isJobOverdue } from '@/lib/orderHelpers'

describe('order & stage helpers', () => {
  it('flags overdue active jobs and excludes delivered/cancelled', () => {
    expect(isJobOverdue({ dueDate: '2026-12-20', isTerminal: false, specialState: 'none', today: '2026-12-30' })).toBe(true)
    expect(isJobOverdue({ dueDate: '2026-12-30', isTerminal: false, specialState: 'none', today: '2026-12-30' })).toBe(false)
    expect(isJobOverdue({ dueDate: '2026-12-20', isTerminal: true, specialState: 'none', today: '2026-12-30' })).toBe(false)
    expect(isJobOverdue({ dueDate: '2026-12-20', isTerminal: false, specialState: 'cancelled', today: '2026-12-30' })).toBe(false)
  })

  it('detects backward stage moves that require rework reason', () => {
    expect(isBackwardStageMove(5, 2)).toBe(true)
    expect(isBackwardStageMove(5, 6)).toBe(false)
    expect(isBackwardStageMove(5, 5)).toBe(false)
  })

  it('returns clear status badges (color + text)', () => {
    expect(getJobStatusBadge({ isOverdue: true, specialState: 'none', isTerminal: false })?.label).toBe('Overdue')
    expect(getJobStatusBadge({ isOverdue: true, specialState: 'rework', isTerminal: false })?.label).toBe('Rework')
    expect(getJobStatusBadge({ isOverdue: false, specialState: 'on_hold', isTerminal: false })?.label).toBe('On Hold')
    expect(getJobStatusBadge({ isOverdue: false, specialState: 'none', isTerminal: true })?.label).toBe('Delivered')
  })
})
