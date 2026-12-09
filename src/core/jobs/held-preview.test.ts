import { describe, expect, it, vi } from 'vitest'

import type { ObjectStore } from '../storage'
import type { Job } from './job-schema'

const { writeInputPreview } = vi.hoisted(() => ({ writeInputPreview: vi.fn(async () => true) }))
vi.mock('../storage', async (original) => ({ ...(await original<typeof import('../storage')>()), writeInputPreview }))

const { keepInputPreview, previewKeyOf } = await import('./run-generation')

const store = {} as ObjectStore
const job = (status: Job['status']) => ({ id: 'j', userId: 'u', status }) as Job
const image = { bytes: new Uint8Array([1]), contentType: 'image/jpeg' }
const prepared = { images: [image], inputs: {}, keys: ['inputs/u/a.jpg'] } as never

describe('the 原图小图 of a held job (recovery D)', () => {
  it('is written for a success, never while the job is held (running) or after a failure', async () => {
    await keepInputPreview({ store }, job('succeeded'), prepared)
    expect(writeInputPreview).toHaveBeenCalledTimes(1)
    writeInputPreview.mockClear()
    await keepInputPreview({ store }, job('running'), prepared)
    await keepInputPreview({ store }, job('failed'), prepared)
    expect(writeInputPreview).not.toHaveBeenCalled()
  })

  it('records the upload it would come from, none for a slot template or without a photo', () => {
    expect(previewKeyOf(prepared)).toBe('inputs/u/a.jpg')
    expect(previewKeyOf({ images: [image], inputs: { slots: {} }, keys: ['inputs/u/a.jpg'] } as never)).toBeUndefined()
    expect(previewKeyOf({ images: [], inputs: {}, keys: [] } as never)).toBeUndefined()
  })
})

describe('the job view of a held job', () => {
  it('carries recovery_until only while the job is running', async () => {
    const { toJobView } = await import('./job-view')
    const base = { id: 'j', userId: 'u', templateId: 't', creditPool: 'paid', visibility: 'private', creditsCost: 90, errorCode: null,
      inputs: {}, createdAt: new Date('2026-12-10T00:00:00Z'), finishedAt: null, recoveryUntil: new Date('2026-12-10T00:12:00Z') } as unknown as Job
    expect(toJobView({ ...base, status: 'running' }).recovery_until).toBe('2026-12-10T00:12:00.000Z')
    expect(toJobView({ ...base, status: 'succeeded' })).not.toHaveProperty('recovery_until')
  })
})
