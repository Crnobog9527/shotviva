import { INPUT_LONG_EDGE } from '@/core/storage/rules'
import { targetSize } from '@/core/storage/upload/compress-image'

import type { Rect } from './crop-math'

// Cuts `rect` (in the photo's displayed pixels, EXIF orientation applied) out of the picked photo
// and returns it as a new File under the same name, ready to replace the original in the batch.
// The canvas is capped at the upload long edge, so a big photo never becomes a big canvas;
// upload compression runs on it as on any picked file.
export async function cropPhoto(url: string, rect: Rect, name: string, sourceType: string): Promise<File> {
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  await image.decode()
  const size = targetSize(rect.width, rect.height, INPUT_LONG_EDGE)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('canvas unavailable')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, rect.left, rect.top, rect.width, rect.height, 0, 0, size.width, size.height)
  const type = sourceType === 'image/png' || sourceType === 'image/webp' ? sourceType : 'image/jpeg'
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92))
  if (!blob) throw new Error('crop failed')
  return new File([blob], name, { type, lastModified: Date.now() })
}
