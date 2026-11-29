// Free-work protection (Owner 2026-11-29): the protected copy, its geometry, and the admin-side
// reader of the tracking mark that copies made before 2026-11-29 carry.
export { freeCopySize, SAMPLE_MAX_EDGE, type SizeRule } from './mark-geometry'
export { CONTENT_TYPE, protectImage, type ProtectedFormat, type ProtectRequest } from './protect'
export { prefixRange } from './tracking-code'
export { readTrackingMark, type TrackingRead } from './tracking-decode'
