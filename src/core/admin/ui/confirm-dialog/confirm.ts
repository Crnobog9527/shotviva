// Pure rules of the shared confirm dialog (DESIGN §7.1.4). Client-safe.

export const REASON_MAX = 500

/** The reason as it is sent: trimmed, and no longer than the dialog allows. */
export function cleanReason(reason: string): string {
  return reason.trim().slice(0, REASON_MAX)
}

/**
 * Whether the confirm button may be pressed: nothing is running, nothing blocks the action (an
 * amount that would take a balance below zero, say), and a required reason is filled in.
 */
export function canConfirm({ reason, required, pending, blocked }: { reason: string; required: boolean; pending: boolean; blocked: boolean }): boolean {
  if (pending || blocked) return false
  return !required || cleanReason(reason) !== ''
}

/** A common reason picked from the chips replaces what is typed; picking the same one again keeps it. */
export function pickReason(current: string, preset: string): string {
  return current.trim() === preset ? current : preset
}
