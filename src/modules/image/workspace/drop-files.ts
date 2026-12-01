import { isUploadContentType, MAX_UPLOAD_BYTES } from '@/core/storage/rules'

import { takeBatch } from './photo-batch'

// Files dropped from the desktop onto Batch create's photos panel. The same rules the picker
// and the upload enforce (type, 20MB, the plan's count): what is wrong is named, what is fine
// goes on to the one intake (usePhotoBatch.add), which keeps the count itself. Pure, so it can
// be tested.
export type DropSort = { accepted: File[]; wrongType: number; tooLarge: number; over: number }

type Dropped = Pick<File, 'type' | 'size'>

export function sortDropped<T extends Dropped>(files: readonly T[], room: number): { accepted: T[]; wrongType: number; tooLarge: number; over: number } {
  const typed = files.filter((file) => isUploadContentType(file.type))
  const sized = typed.filter((file) => file.size <= MAX_UPLOAD_BYTES)
  const { accepted, dropped } = takeBatch(sized, room)
  return { accepted, wrongType: files.length - typed.length, tooLarge: typed.length - sized.length, over: dropped }
}

// Only a drag that carries files is ours; text or a link dragged across the page is ignored.
export function carriesFiles(types: readonly string[] | undefined): boolean {
  return Array.from(types ?? []).includes('Files')
}

// Clicking the empty frame opens the picker only on a mouse (fine pointer): a phone tap on the
// frame stays as it was, with its two buttons.
export function opensPickerOnClick(finePointer: boolean): boolean {
  return finePointer
}
