import { authorByName, authorPath, type BlogAuthor } from './authors'
import { BLOG_PATH, postPath, type PostSummary } from './rules'

// What the switch needs of a published post: where it lives and whose it is.
export type PostAddress = Pick<PostSummary, 'locale' | 'slug' | 'authorName'>

const BLOG_PATTERNS: readonly string[] = [BLOG_PATH, postPath('[slug]'), authorPath('[slug]')]

// One of the blog's address patterns in a site's translated-paths list.
export const isBlogPattern = (path: string): boolean => BLOG_PATTERNS.includes(path)

// The pages that exist in both languages, for the language switch (ARCHITECTURE §17). The
// blog's patterns in `base` say "any slug"; a post or author page only has a /zh (or English)
// counterpart when the other language published it, the rule hreflang follows (seo.ts). Without
// the counterpart the switch falls back to the other language's home instead of a 404 (建站规格 R8).
export function translatedPathsWithBlog(
  base: readonly string[],
  published: readonly PostAddress[],
  authors: readonly BlogAuthor[],
): string[] {
  const en = published.filter((post) => post.locale === 'en')
  const zh = published.filter((post) => post.locale === 'zh')
  const zhSlugs = new Set(zh.map((post) => post.slug))
  const both = en.filter((post) => zhSlugs.has(post.slug))
  const authorsOf = (posts: readonly PostAddress[]) => authors.filter((author) => posts.some((post) => authorByName([author], post.authorName)))
  const zhAuthors = new Set(authorsOf(zh).map((author) => author.slug))
  const sharedAuthors = authorsOf(en).filter((author) => zhAuthors.has(author.slug))
  return [
    ...base.filter((path) => !BLOG_PATTERNS.includes(path)),
    ...(en.length > 0 && zh.length > 0 ? [BLOG_PATH] : []),
    ...both.map((post) => postPath(post.slug)),
    ...sharedAuthors.map((author) => authorPath(author.slug)),
  ]
}
