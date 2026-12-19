import 'server-only'

import type { Locale } from '@/core/i18n/locales'
import { cachedCatalogueIndex, cachedPosterTemplates, cachedWebTemplates, type CatalogueIndex, type LocalizedTemplate } from '@/core/templates'

import { toCatalogueTemplate, type CatalogueTemplate } from '../catalogue/catalogue-template'
import { pickerBrowse, type PickerBrowse } from '../catalogue/picker-browse'

export type TemplateChoices = { templates: CatalogueTemplate[]; browse: PickerBrowse | null }

type Deps = {
  read: (locale: Locale, includeSeriesMembers: boolean) => Promise<LocalizedTemplate[]>
  posters: (locale: Locale) => Promise<LocalizedTemplate[]>
  index: (locale: Locale) => Promise<CatalogueIndex | null>
  toCard: (template: LocalizedTemplate) => CatalogueTemplate
}
const DEPS: Deps = { read: cachedWebTemplates, posters: cachedPosterTemplates, index: cachedCatalogueIndex, toCard: toCatalogueTemplate }

// Every live web template, series members included, laid out as Create lays them out: what the
// batch picker shows, for an admin choosing one template (the wishlist's 标记已做出, Owner
// 2026-12-19). Unlike batch create nothing is left out for taking no photo or named slots, and
// the dense-text poster templates (which the web catalogue read leaves out) are added: a request
// may well have become such a template, and the old select offered every one.
export async function loadTemplateChoices(locale: Locale, deps: Deps = DEPS): Promise<TemplateChoices> {
  const [live, posters, index] = await Promise.all([deps.read(locale, true), deps.posters(locale), deps.index(locale)])
  const templates = [...live, ...posters].map(deps.toCard)
  return { templates, browse: pickerBrowse(index, templates, locale === 'zh') }
}
