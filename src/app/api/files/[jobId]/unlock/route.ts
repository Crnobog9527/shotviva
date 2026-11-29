import { revalidateTag } from 'next/cache'
import { NextResponse } from 'next/server'

import { errorResponse } from '@/core/api-response'
import { createAdminSupabase, requireApiUser } from '@/core/auth'
import { GALLERY_CACHE_TAG } from '@/core/gallery/cache'
import { unlockWork } from '@/core/jobs'

// POST → 解锁原图 (ARCHITECTURE §6.2, 2044): unlocks the caller's own free work for its price in
// paid credits, once; a repeat answers the first unlock and charges nothing. 402 when the paid
// credits that must pay are short, 403 when it cannot be unlocked (no price, or a personal work
// while a company seat), 404 for anything that is not the caller's unlockable free work.
export async function POST(_request: Request, { params }: RouteContext<'/api/files/[jobId]/unlock'>) {
  try {
    const user = await requireApiUser()
    const jobId = (await params).jobId
    const unlocked = await unlockWork(createAdminSupabase(), { userId: user.id, jobId })
    // A public work's gallery copies are now the clean ones (other keys); its page re-renders.
    if (unlocked.applied) revalidateTag(GALLERY_CACHE_TAG, { expire: 0 })
    return NextResponse.json(unlocked, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return errorResponse(error, 'files.unlock')
  }
}
