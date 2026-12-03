import { describe, expect, it } from 'vitest'

import { flatParams, hasFilters, listHref, nextSort, pageCount, pageOffset, parsePage, parsePageSize, parseSort } from './list-url'

describe('data-list address helpers', () => {
  it('keeps the first value of each parameter and drops empty ones', () => {
    expect(flatParams({ q: ' a@b ', kind: ['credits', 'ban'], empty: '', none: undefined })).toEqual({ q: 'a@b', kind: 'credits' })
  })

  it('drops the page when a filter changes, keeps it for paging and sorting', () => {
    const query = { q: 'x', page: '3', size: '50' }
    expect(listHref('/admin/audit', query, { kind: 'ban' })).toBe('/admin/audit?q=x&size=50&kind=ban')
    expect(listHref('/admin/audit', query, { page: '4' })).toBe('/admin/audit?q=x&page=4&size=50')
    expect(listHref('/admin/audit', query, { q: undefined })).toBe('/admin/audit?size=50')
  })

  it('never writes page 1 and gives the bare path for an empty query', () => {
    expect(listHref('/admin/audit', { page: '2' }, { page: '1' })).toBe('/admin/audit')
    expect(listHref('/admin/audit', {})).toBe('/admin/audit')
  })

  it('reads page and page size defensively', () => {
    expect(parsePage(undefined)).toBe(1)
    expect(parsePage('0')).toBe(1)
    expect(parsePage('2.5')).toBe(1)
    expect(parsePage('7')).toBe(7)
    expect(parsePage('10001')).toBe(1)
    expect(parsePageSize('50', [30, 50, 100])).toBe(50)
    expect(parsePageSize('40', [30, 50, 100])).toBe(30)
    expect(pageCount(0, 30)).toBe(1)
    expect(pageCount(61, 30)).toBe(3)
    expect(pageOffset(3, 30)).toBe(60)
  })

  it('reads and flips the sort', () => {
    const fallback = { column: 'created', descending: true }
    expect(parseSort('-created', ['created'], fallback)).toEqual(fallback)
    expect(parseSort('created', ['created'], fallback)).toEqual({ column: 'created', descending: false })
    expect(parseSort('secret', ['created'], fallback)).toEqual(fallback)
    expect(nextSort(fallback, 'created')).toBe('created')
    expect(nextSort({ column: 'created', descending: false }, 'created')).toBe('-created')
    expect(nextSort(fallback, 'other')).toBe('-other')
  })

  it('tells a filtered list from a plain one', () => {
    expect(hasFilters({ size: '50', page: '2' }, ['q', 'kind'])).toBe(false)
    expect(hasFilters({ kind: 'ban' }, ['q', 'kind'])).toBe(true)
  })
})
