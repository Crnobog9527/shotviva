import 'server-only'

import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

import { MAX_BATCH_SIZE } from '../../billing'
import { AppError } from '../../errors'
import { downloadVariantKeyFor, outputKeyFor } from '../../storage'
import { workMarkFor, type WorkMark } from '../../storage/rules'
import type { DownloadBackground } from '../../storage/rules/download-background'
import { isCutOut } from '../job-cut-out'

const entry = z.object({
  id: z.uuid(), output_key: z.string(), position: z.coerce.number().int().min(1).max(MAX_BATCH_SIZE),
  photo: z.string(), template: z.string(), background: z.string().nullable(),
  credit_pool: z.enum(['free', 'paid']), org_id: z.uuid().nullable(), unlocked_at: z.string().nullable(),
})

// A copy staged before packing: a paid cut-out's white JPEG, or a free cell's protected copy
// (§6.2: the corner mark or the sample, white JPEG or, for a 透明底 cut-out, PNG with its alpha).
export type StagedCopy = { source: string; key: string } & ({ kind: 'white' } | { kind: 'marked'; mark: WorkMark; background: DownloadBackground })

function safePart(name: string) {
  const clean = name.normalize('NFKC').replace(/[^\p{L}\p{N} -]+/gu, '_').trim()
  return [...clean].slice(0, 28).join('') || '_'
}

export function archiveFilename(photo: string, template: string, position: number, extension: 'png' | 'jpg' = 'png') {
  return `${safePart(photo.replace(/\.[a-z0-9]{1,5}$/i, ''))}_${safePart(template)}_${position}.${extension}`
}

// 白底 (the default) puts each cut-out in as its flattened white JPEG, staged next to the single
// download's (job-file.ts); 透明底 keeps the PNG originals. Works that are not cut-outs are always
// their original. A free cell (made while batches took free credits, 2036 and 2042 until 2051) goes in as its protected
// copy, never its original and never left out (ARCHITECTURE §8「批量打包」): the same files its
// single download gives. `staged` lists the copies the caller makes before packing.
export async function batchArchive(db: SupabaseClient, userId: string, batchId: string, background: DownloadBackground = 'white') {
  const { data, error } = await db.from('generation_jobs')
    .select('id,output_key,credit_pool,org_id,unlocked_at,position:inputs->>batch_position,photo:inputs->>batch_photo_name,template:inputs->>batch_template_name,background:inputs->>background')
    .eq('user_id', userId).eq('batch_id', batchId).eq('status', 'succeeded').is('deleted_at', null).is('org_access_ended_at', null)
    .limit(MAX_BATCH_SIZE)
  if (error) throw new AppError('INTERNAL', 'Batch lookup failed', { cause: error })
  if (!data.length) throw new AppError('NOT_FOUND', 'No completed works in this batch')
  const rows = z.array(entry).parse(data).sort((a, b) => a.position - b.position)
  const staged: StagedCopy[] = []
  const files = rows.map(r => {
    if (r.output_key !== outputKeyFor(userId, r.id)) throw new AppError('INTERNAL', 'Invalid batch output')
    const cutOut = isCutOut({ inputs: { background: r.background } })
    // A free cell unlocked with paid credits (2044) goes in clean, like a paid one.
    const mark = workMarkFor({ creditPool: r.credit_pool, orgId: r.org_id, unlockedAt: r.unlocked_at })
    if (mark) {
      const keepAlpha = background === 'transparent' && cutOut !== false
      const key = downloadVariantKeyFor(userId, r.id, keepAlpha ? 'marked' : 'marked-white', mark)
      staged.push({ source: r.output_key, key, kind: 'marked', mark, background: keepAlpha ? 'transparent' : 'white' })
      return { jobId: r.id, key, name: archiveFilename(r.photo, r.template, r.position, keepAlpha ? 'png' : 'jpg') }
    }
    if (background === 'white' && cutOut) {
      const key = downloadVariantKeyFor(userId, r.id, 'white')
      staged.push({ source: r.output_key, key, kind: 'white' })
      return { jobId: r.id, key, name: archiveFilename(r.photo, r.template, r.position, 'jpg') }
    }
    return { jobId: r.id, key: r.output_key, name: archiveFilename(r.photo, r.template, r.position) }
  })
  const revision = createHash('sha256').update(JSON.stringify(files)).digest('hex')
  return { files, staged, key: `inputs/${userId}/batch-exports/${batchId}/${revision}.zip`, name: `shotviva-${batchId}.zip` }
}
