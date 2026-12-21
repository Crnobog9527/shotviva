import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

import type { SupabaseClient } from '@supabase/supabase-js'
import sharp from 'sharp'

import { INPUT_JPEG_QUALITY, INPUT_LONG_EDGE, MAX_UPLOAD_BYTES, type Matte } from '../../src/core/storage/rules'
import { matteOf } from '../../src/core/storage/see-through'
import { sniffImageType, type ObjectStore } from '../../src/core/storage'
import { confirmTestPhoto } from '../../src/modules/image/test-run/test-photos'
import { findTestPhoto } from '../../src/modules/image/test-run/test-run-store'
import type { TemplateItem } from '../template-apply/schema'
import { digest, uuidFrom } from './cells'

// Test photos from local files, as the admin panel's upload makes them: the browser's compression
// (JPEG, long edge INPUT_LONG_EDGE, INPUT_JPEG_QUALITY), the object under admin-tests/photos/, then
// confirmTestPhoto (thumbnail and the admin_test_photos row). The photo id comes from the file's
// bytes, so the same file is uploaded and listed once however often it is used.

export async function readPhoto(baseDir: string, path: string) {
  const full = resolve(baseDir, path)
  const info = await stat(full).catch(() => null)
  if (!info?.isFile() || info.size < 1 || info.size > MAX_UPLOAD_BYTES) throw new Error(`样图 ${path} 不存在、为空或超过 20MB`)
  const bytes = new Uint8Array(await readFile(full))
  if (!sniffImageType(bytes)) throw new Error(`样图 ${path} 不是 JPEG、PNG 或 WebP`)
  return { bytes, hash: createHash('sha256').update(bytes).digest('hex') }
}

// A see-through file is laid on the same ground as the browser's compression does
// (rules/alpha-matte.ts); before 2026-11-14 its transparent area became black here too.
async function compress(bytes: Uint8Array, matte: Matte | null) {
  const resized = sharp(bytes, { limitInputPixels: 120_000_000 }).rotate()
    .resize({ width: INPUT_LONG_EDGE, height: INPUT_LONG_EDGE, fit: 'inside', withoutEnlargement: true })
  return (matte ? resized.flatten({ background: matte }) : resized)
    .jpeg({ quality: Math.round(INPUT_JPEG_QUALITY * 100) }).toBuffer()
}

export async function ensureTestPhoto(deps: { db: SupabaseClient; store: ObjectStore }, actorId: string, photo: { bytes: Uint8Array; hash: string }) {
  const matte = await matteOf(photo.bytes)
  // A see-through file gets a new id, so the black copy uploaded before the fix is not reused.
  const id = uuidFrom(matte ? digest(['matte', photo.hash]) : photo.hash)
  if (await findTestPhoto(deps.db, id)) {
    // Reused: counts as used now, so no other window's 30-day tidy (tidy.ts) deletes it mid-run.
    const { error } = await deps.db.from('admin_test_photos').update({ last_used_at: new Date().toISOString() }).eq('id', id)
    if (error) throw new Error('测试照片使用时间更新失败')
    return id
  }
  const key = `admin-tests/photos/${id}.jpg`
  await deps.store.put(key, await compress(photo.bytes, matte), 'image/jpeg')
  await confirmTestPhoto(deps, actorId, id, key)
  return id
}

// Every test image the batch's trial inputs name (photo or slots), read once: path → bytes and hash.
export async function photoHashes(items: TemplateItem[], baseDir: string) {
  const photos = new Map<string, { bytes: Uint8Array; hash: string }>()
  for (const input of items.flatMap(item => item.trial?.inputs ?? [])) {
    for (const path of [input.photo, ...Object.values(input.slots ?? {})]) {
      if (path && !photos.has(path)) photos.set(path, await readPhoto(baseDir, path))
    }
  }
  return photos
}
