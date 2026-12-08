'use client'

import { Component, type ReactNode } from 'react'

import { captureError } from '@/core/analytics/browser'
import { Button } from '@/core/ui/button'

import { USERS_COPY } from './copy'

const COPY = USERS_COPY.dialog

type Props = {
  // What the fallback says, and an optional second button (the dialog's own 关闭).
  message: string
  onClose?: () => void
  // Where the fallback sits: a tab panel shows it as is; the whole dialog puts it in a dialog.
  frame?: (fallback: ReactNode) => ReactNode
  children?: ReactNode
}

// Keeps a render or effect failure inside the user dialog (Owner 2026-12-08): one tab that fails
// shows this in its place with 重试, the other tabs and the admin page behind stay. Without it
// the error went past the admin error page to the app one and the whole page was replaced.
export class DialogBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    captureError(error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    const { message, onClose, frame = (node: ReactNode) => node } = this.props
    return frame(<DialogFailed message={message} onRetry={() => this.setState({ failed: false })} onClose={onClose} />)
  }
}

export function DialogFailed({ message, onRetry, onClose }: { message: string; onRetry: () => void; onClose?: () => void }) {
  return (
    <div role="alert" className="grid justify-items-center gap-3 py-12 text-center text-sm">
      <p className="text-destructive">{message}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={onRetry}>
          {COPY.retry}
        </Button>
        {onClose ? (
          <Button size="sm" variant="ghost" onClick={onClose}>
            {COPY.close}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
