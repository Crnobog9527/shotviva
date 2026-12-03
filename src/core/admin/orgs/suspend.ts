import type { OrgStatus } from './types'

// A save that turns the workspace off asks first (DESIGN §7.1.4: switching off something that
// affects users). Saving it back on, or any other change, goes straight through as before.
export function savingSuspends(saved: OrgStatus, chosen: OrgStatus): boolean {
  return saved === 'active' && chosen === 'suspended'
}
