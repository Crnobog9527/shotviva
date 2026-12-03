import type { AdminTemplate } from '../templates/types'

import type { SeriesOption } from './catalog-groups'
import { featuredIds } from './featured-state'

// What taking a template off sale costs besides hiding it (migration trigger
// template_leaves_series_on_unpublish and setTemplatesActive): it leaves its series and the home
// featured list, and putting it back restores neither. Computed from the rows the page already
// holds; the series' language names follow the preview (the English site falls back to Chinese).
export type UnpublishEffects = {
  series: { nameZh: string; nameEn: string; remaining: number } | null
  featured: { position: number; total: number } | null
}

function seriesEffect(template: Pick<AdminTemplate, 'id' | 'seriesId'>, templates: readonly AdminTemplate[], series: readonly SeriesOption[]): UnpublishEffects['series'] {
  const id = template.seriesId
  if (!id) return null
  const option = series.find((item) => item.id === id)
  const nameZh = option?.nameZh ?? id
  return {
    nameZh,
    nameEn: option?.nameEn?.trim() || nameZh,
    remaining: templates.filter((row) => row.seriesId === id && row.id !== template.id && row.isActive).length,
  }
}

export function unpublishEffects(
  template: Pick<AdminTemplate, 'id' | 'seriesId' | 'isActive'>,
  templates: readonly AdminTemplate[],
  series: readonly SeriesOption[],
): UnpublishEffects {
  const ids = featuredIds(templates.filter((row) => row.isActive))
  const index = ids.indexOf(template.id)
  return { series: seriesEffect(template, templates, series), featured: index >= 0 ? { position: index + 1, total: ids.length } : null }
}
