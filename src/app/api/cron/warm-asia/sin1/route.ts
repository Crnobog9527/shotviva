import { warmAsiaRoute } from '@/core/cdn/asia-warm'

// Vercel cron every 10 minutes, run in sin1 (vercel.json `functions`): asks for the public
// pages from inside Singapore so the sin1 edge holds them for mainland visitors
// (core/cdn/asia-warm.ts). Bearer CRON_SECRET only.
export const maxDuration = 60

export function GET(request: Request) {
  return warmAsiaRoute(request, 'sin1')
}
