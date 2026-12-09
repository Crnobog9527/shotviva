import 'server-only'

import sharp from 'sharp'

import type { ProviderInput } from '@/core/jobs'
import { sniffImageType } from '@/core/storage'

import { outputSize, sourcePhoto } from './output-size'

// A vendor's base64 image as the site's PNG. Throws on anything that is not a real image of the
// declared type; callers turn that into a provider failure. Shared by the OpenRouter and Ark
// adapters, which both return b64_json.
export async function pngFromBase64(b64: string, mediaType: string | null | undefined, input: ProviderInput): Promise<Uint8Array> {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new Error('invalid base64 image')
  return pngFromBytes(Buffer.from(b64, 'base64'), mediaType, input)
}

// The same for raw bytes (Ark's response_format url: the image downloaded from its storage).
// What the PNG is made to: the job's tier and ratio, and its photo's size for an 'original' ratio.
export type PngShape = { resolution: ProviderInput['resolution']; aspectRatio: string; source?: { width?: number; height?: number } }

export function pngFromBytes(bytes: Uint8Array, mediaType: string | null | undefined, input: ProviderInput): Promise<Uint8Array> {
  return pngOfShape(bytes, mediaType, { resolution: input.resolution, aspectRatio: input.aspectRatio, source: sourcePhoto(input) })
}

export async function pngOfShape(bytes: Uint8Array, mediaType: string | null | undefined, shape: PngShape): Promise<Uint8Array> {
  const type = sniffImageType(bytes)
  if (!type || type === 'image/heic' || (mediaType && type !== mediaType)) throw new Error('invalid image format')
  // All downstream outputs are PNG. Limit decode memory and preserve framing when a native 4K output is
  // scaled to the site's 4K size table (2880² at 1:1).
  const image = sharp(bytes, { limitInputPixels: 32_000_000 }).rotate()
  if (shape.resolution === '4k') {
    image.resize({ ...outputSize('4k', shape.aspectRatio, shape.source), fit: 'inside', withoutEnlargement: true })
  }
  return image.png().toBuffer()
}
