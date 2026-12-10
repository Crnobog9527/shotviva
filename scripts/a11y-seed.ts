/**
 * pnpm a11y:seed: the templates the signed-in accessibility scan opens (scripts/a11y-app.ts), put
 * into the local Supabase before the build under test starts, so its catalogue cache has them.
 * Refuses a database that is not on this machine (scripts/a11y-local.ts).
 */
import { seedTemplates } from './a11y-app'
import { assertLoopback } from './a11y-local'

seedTemplates(assertLoopback(process.env.SUPABASE_DB_URL, 'SUPABASE_DB_URL').toString())
  .then(() => console.log('a11y: scan templates seeded'))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
