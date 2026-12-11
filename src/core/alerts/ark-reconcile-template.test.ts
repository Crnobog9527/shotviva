import { describe, expect, it } from 'vitest'

import { arkReconcile } from './fee-reconcile-template'
import { alertPolicy } from './alert-kinds'

describe('ark_reconcile alert', () => {
  it('names the day, the totals, the extra images and the hint hours, once per day', () => {
    const alert = { kind: 'ark_reconcile' as const, day: '2026-12-09', ark: 154, ours: 150, extra: 4, hours: [{ hour: 20, ark: 30, ours: 26 }] }
    const { line } = arkReconcile(alert)
    expect(line).toContain('2026-12-09 火山按正式站 Key 计费约 154 张图，我们的记录只有 150 张，多计费约 4 张（20 点 火山约 30 / 我们 26）')
    expect(line).toContain('同一个 Key 上还有别的调用')
    expect(alertPolicy(alert).key).toBe('ark_reconcile:2026-12-09')
  })

  it('says when the day could not be read', () => {
    const alert = { kind: 'ark_reconcile' as const, day: '2026-12-09', error: 'GetInferenceUsage HTTP 401' }
    expect(arkReconcile(alert).line).toContain('2026-12-09 的火山用量没取到（GetInferenceUsage HTTP 401）')
    expect(alertPolicy(alert).key).toBe('ark_reconcile:2026-12-09')
  })

  it('says the filters did not match when Ark is far below us', () => {
    const alert = { kind: 'ark_reconcile' as const, day: '2026-12-09', mismatch: { ark: 0, ours: 12 } }
    expect(arkReconcile(alert).line).toContain('对账条件没对上')
    expect(alertPolicy(alert).key).toBe('ark_reconcile:2026-12-09')
  })
})
