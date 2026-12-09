import { describe, expect, it } from 'vitest'

import { arkReconcile } from './fee-reconcile-template'
import { alertPolicy } from './alert-kinds'

describe('ark_reconcile alert', () => {
  it('names the day, the totals, the gap and the hours, once per day', () => {
    const alert = { kind: 'ark_reconcile' as const, day: '2026-12-09', ark: 154, ours: 39, gaps: [{ hour: 20, ark: 30, ours: 5 }] }
    expect(arkReconcile(alert).line).toContain('2026-12-09 火山按正式站 Key 计费 154 张，我们的任务只记到 39 张，差 25 张（20 点 火山 30 / 我们 5）')
    expect(alertPolicy(alert).key).toBe('ark_reconcile:2026-12-09')
  })
})
