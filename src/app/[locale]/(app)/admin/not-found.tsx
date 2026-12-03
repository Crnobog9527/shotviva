import { AdminNotFound } from '@/core/admin/shell'

// notFound() from any page under /admin lands here, inside the admin layout (the shell stays).
// It is only ever reached by an admin: the proxy answers everyone else with a 404 before anything
// renders, and when the layout's own requireAdmin() calls notFound() that one is handled above
// this segment, by the app's page, as before (a segment's not-found sits inside its layout).
export default function NotFound() {
  return <AdminNotFound />
}
