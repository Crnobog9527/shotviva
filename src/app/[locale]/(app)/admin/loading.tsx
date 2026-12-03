import { AdminLoading } from '@/core/admin/shell'

// Every admin page's loading state: Next wraps the page (not this segment's layout) in a
// Suspense boundary with this as the fallback, so the shell paints first and the page streams in.
export default function Loading() {
  return <AdminLoading />
}
