import { describe, expect, it } from 'vitest'

import { batchArchive } from './archive'

const USER = '11111111-1111-4111-8111-111111111111'
const BATCH = '33333333-3333-4333-8333-333333333333'
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`

// The one query batchArchive makes, answered with these rows; it records the columns asked for.
function db(rows: Record<string, unknown>[]) {
  const seen = { select: '' }
  const chain = {
    select(columns: string) { seen.select = columns; return chain },
    eq: () => chain,
    is: () => chain,
    limit: () => Promise.resolve({ data: rows, error: null }),
  }
  return { client: { from: () => chain } as never, seen }
}

const ORG = '44444444-4444-4444-8444-444444444444'
const row = (n: number, background: string | null, pool: 'free' | 'paid' = 'paid', org: string | null = null) => ({
  id: id(n), output_key: `outputs/${USER}/${id(n)}.png`, position: String(n), photo: `IMG_${n}.jpg`, template: 'Main image', background,
  credit_pool: pool, org_id: org, unlocked_at: null as string | null,
})

describe('batch ZIP with cut-outs (白底 / 透明底)', () => {
  const rows = [row(2, 'transparent'), row(1, null), row(3, 'opaque')]

  it('白底 (the default): cut-outs go in as their staged white JPEG, the rest as originals', async () => {
    const { client, seen } = db(rows)
    const archive = await batchArchive(client, USER, BATCH)
    expect(seen.select).toContain('background:inputs->>background')
    expect(archive.files.map((file) => [file.key, file.name])).toEqual([
      [`outputs/${USER}/${id(1)}.png`, 'IMG_1_Main image_1.png'],
      [`inputs/${USER}/downloads/${id(2)}-white.jpg`, 'IMG_2_Main image_2.jpg'],
      [`outputs/${USER}/${id(3)}.png`, 'IMG_3_Main image_3.png'],
    ])
    expect(archive.staged).toEqual([{ source: `outputs/${USER}/${id(2)}.png`, key: `inputs/${USER}/downloads/${id(2)}-white.jpg`, kind: 'white' }])
  })

  it('透明底: every file is its original PNG, and the ZIP is a different object', async () => {
    const white = await batchArchive(db(rows).client, USER, BATCH, 'white')
    const clear = await batchArchive(db(rows).client, USER, BATCH, 'transparent')
    expect(clear.files.every((file) => file.key.startsWith('outputs/') && file.name.endsWith('.png'))).toBe(true)
    expect(clear.staged).toEqual([])
    expect(clear.key).not.toBe(white.key)
  })
})

// 批量也放开 (2042): free cells are packed as their protected copies, never their originals,
// never left out (ARCHITECTURE §8「批量打包」).
describe('batch ZIP with free cells', () => {
  const rows = [row(1, null, 'paid'), row(2, null, 'free'), row(3, 'transparent', 'free', ORG)]

  it('packs each free cell as its marked copy: the corner mark, or the sample for an org work', async () => {
    const { client, seen } = db(rows)
    const archive = await batchArchive(client, USER, BATCH)
    expect(seen.select).toContain('credit_pool')
    expect(seen.select).toContain('org_id')
    expect(archive.files.map((file) => file.key)).toEqual([
      `outputs/${USER}/${id(1)}.png`,
      `inputs/${USER}/downloads/${id(2)}-marked-p2c-white.jpg`,
      `inputs/${USER}/downloads/${id(3)}-marked-p2s-white.jpg`,
    ])
    expect(archive.staged.map((copy) => copy.kind === 'marked' && [copy.mark, copy.background])).toEqual([['corner', 'white'], ['sample', 'white']])
  })

  it('透明底: a free cut-out keeps its alpha under the mark; no free original ever goes in', async () => {
    const archive = await batchArchive(db(rows).client, USER, BATCH, 'transparent')
    expect(archive.files.map((file) => file.key)).toEqual([
      `outputs/${USER}/${id(1)}.png`,
      // Unknown whether it is a cut-out: the 透明底 file its single download gives, a marked PNG.
      `inputs/${USER}/downloads/${id(2)}-marked-p2c.png`,
      `inputs/${USER}/downloads/${id(3)}-marked-p2s.png`,
    ])
    expect(archive.files.map((file) => file.name)).toEqual(['IMG_1_Main image_1.png', 'IMG_2_Main image_2.png', 'IMG_3_Main image_3.png'])
  })
})

// 解锁原图 (2044): an unlocked free cell is the clean original, like a paid one.
describe('batch ZIP with an unlocked free cell', () => {
  it('packs the unlocked cell as its original and the locked one as its marked copy', async () => {
    const rows = [{ ...row(1, null, 'free'), unlocked_at: '2026-11-29T00:00:00Z' }, row(2, null, 'free')]
    const { client, seen } = db(rows)
    const archive = await batchArchive(client, USER, BATCH)
    expect(seen.select).toContain('unlocked_at')
    expect(archive.files.map((file) => file.key)).toEqual([
      `outputs/${USER}/${id(1)}.png`,
      `inputs/${USER}/downloads/${id(2)}-marked-p2c-white.jpg`,
    ])
  })
})
