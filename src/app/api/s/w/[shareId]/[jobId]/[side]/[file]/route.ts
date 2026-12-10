import { NextResponse, type NextRequest } from 'next/server'

import { errorResponse } from '@/core/api-response'
import { createAdminSupabase } from '@/core/auth'
import { AppError } from '@/core/errors'
import { r2Store } from '@/core/storage'
import { isShareImageSide, SHARE_DISPLAY_FILE, sharedDisplayUrl } from '@/core/work-share'

// GET → the 768 px display copy of one image of a shared work collection, for the share page
// when its images go through the image CDN (core/work-share/share-image-host.ts). The same live
// check as the full file's route one level up (a revoked link, someone else's job, a deleted work,
// a before not opted into: the same 404), then a 302 to the copy signed for 5 minutes, which
// EdgeOne follows and keeps for 60 seconds; no image bytes pass the function (AGENTS §6). The name
// ends in .webp so the proxy never runs here: no session, no cookie, nothing personal in a
// response the CDN keeps. Nothing is cached on Vercel.
export async function GET(_request: NextRequest, { params }: RouteContext<'/api/s/w/[shareId]/[jobId]/[side]/[file]'>) {
  try {
    const { shareId, jobId, side, file } = await params
    if (!isShareImageSide(side) || file !== SHARE_DISPLAY_FILE) throw new AppError('NOT_FOUND', 'Not found')
    const url = await sharedDisplayUrl({ db: createAdminSupabase(), store: r2Store() }, { shareId, jobId, side })
    return NextResponse.redirect(url, { status: 302, headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' } })
  } catch (error) {
    return errorResponse(error, 'work_share.display_image')
  }
}
