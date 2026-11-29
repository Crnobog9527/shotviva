import { storedPublicKeys } from '../templates/copy-fields'
import type { LocalizedTemplate } from '../templates/localize'
import { galleryCopyVersion, type GalleryCopyVersion } from './copy-version'
import { publicCopy } from './public-copy'
import type { GalleryRow } from './reads'

// What a gallery page shows of one work (ARCHITECTURE §9 第 3 条): the template's name and
// category in the page's language, the public copy fields with their labels, and whether it carries the
// watermark. A work whose template is no longer on sale is not shown: "make one like this" could
// not open it.
export type GalleryWorkView = {
  id: string
  templateId: string
  templateName: string
  category: string
  copy: { label: string; value: string }[]
  // The copy its image URL names (copy-version.ts).
  version: GalleryCopyVersion
}

export function galleryWorkView(row: GalleryRow, catalogue: readonly LocalizedTemplate[]): GalleryWorkView | null {
  const template = catalogue.find((entry) => entry.id === row.templateId)
  if (!template) return null
  // Only fields public both when the work was made (its snapshot) and now (fields.copy[].public):
  // a user's other words stay theirs, and making a field public later is never retroactive.
  const madePublic = storedPublicKeys(row.inputs.copy_public)
  const labels = new Map(template.fields.copy.filter((field) => field.public && madePublic.has(field.key)).map((field) => [field.key, field.label]))
  return {
    id: row.id,
    templateId: template.id,
    templateName: template.name,
    category: template.category,
    copy: publicCopy(row).flatMap((field) => {
      const label = labels.get(field.key)
      return label ? [{ label, value: field.value }] : []
    }),
    version: galleryCopyVersion(row),
  }
}
