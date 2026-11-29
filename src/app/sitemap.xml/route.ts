import { cachedSitemapPosts } from '@/core/blog'
import { closedSeoFileResponse, SITEMAP_NAMES, sitemapIndexXml, xmlResponse } from '@/core/seo'
import { site } from '@/site/site.config'

// Sitemap index; child sitemaps are listed in core/seo/sitemap.ts (建站规格 R6). The blog's is
// listed only once a post is published (same cache tag as the blog sitemap, so a publish or
// take-down shows here at once). 404 while the pre-launch switch is closed (ARCHITECTURE §12.0).
export async function GET() {
  const closed = await closedSeoFileResponse()
  if (closed) return closed
  const hasPosts = (await cachedSitemapPosts()).length > 0
  return xmlResponse(sitemapIndexXml(site, SITEMAP_NAMES.filter((name) => hasPosts || name !== 'sitemap-blog')))
}
