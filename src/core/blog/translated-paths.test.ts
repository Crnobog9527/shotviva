import { describe, expect, it } from 'vitest'

import { matchesPaths } from '../i18n/paths'
import type { BlogAuthor } from './authors'
import { translatedPathsWithBlog, type PostAddress } from './translated-paths'

const author = (slug: string, name: string) => ({ slug, name }) as BlogAuthor
const post = (slug: string, authorName: string, locale: 'en' | 'zh' = 'en') => ({ locale, slug, authorName }) as PostAddress
const authors = [author('simon-lee', 'Simon Lee')]
const base = ['/', '/pricing', '/blog', '/blog/[slug]', '/blog/author/[slug]']

describe('translatedPathsWithBlog', () => {
  it('drops the blog pages that exist in one language only', () => {
    const paths = translatedPathsWithBlog(base, [post('how-to', 'Simon Lee')], authors)
    expect(paths).toEqual(['/', '/pricing'])
    for (const path of ['/blog', '/blog/how-to', '/blog/author/simon-lee']) expect(matchesPaths(path, paths)).toBe(false)
  })

  it('keeps a post, its author and the list once both languages have them', () => {
    const paths = translatedPathsWithBlog(base, [post('a', 'Simon Lee'), post('b', 'Simon Lee'), post('a', 'Simon Lee', 'zh')], authors)
    expect(matchesPaths('/blog', paths)).toBe(true)
    expect(matchesPaths('/blog/a', paths)).toBe(true)
    expect(matchesPaths('/blog/b', paths)).toBe(false)
    expect(matchesPaths('/blog/author/simon-lee', paths)).toBe(true)
  })
})
