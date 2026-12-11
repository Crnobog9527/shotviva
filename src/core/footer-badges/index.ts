// "Featured on" footer badges (ARCHITECTURE §10「页脚徽章」). Server reads here; the admin side
// lives in core/admin; client code imports the shared rules from './schema'.
export { FOOTER_BADGES_CACHE_TAG, footerBadges, loadFooterBadgeRows } from './read'
export * from './schema'
