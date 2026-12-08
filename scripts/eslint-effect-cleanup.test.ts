import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// The repo's lint config forbids an effect arrow whose expression body is a method call: the
// call's result becomes React's cleanup, and Chrome's scrollTo() returns a Promise, so the user
// dialog threw "is not a function" when it was hidden and the admin page fell to the error
// boundary (2026-12-08). This runs the real config over a few snippets.

const eslint = new ESLint({ cwd: process.cwd() })

async function problems(effect: string): Promise<string[]> {
  const code = `'use client'\n\nimport { useEffect, useRef } from 'react'\n\nexport function Panel({ tab }: { tab: string }) {\n  const body = useRef<HTMLDivElement>(null)\n  ${effect}\n  return <div ref={body}>{tab}</div>\n}\n`
  const [result] = await eslint.lintText(code, { filePath: 'src/core/admin/users-ui/effect-probe.tsx' })
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-syntax').map((m) => m.message)
}

describe('effect cleanup lint rule', () => {
  it('rejects a method call as an effect arrow body, with or without optional chaining', async () => {
    expect(await problems('useEffect(() => body.current?.scrollTo({ top: 0 }), [tab])')).toHaveLength(1)
    expect(await problems('useEffect(() => document.body.focus(), [tab])')).toHaveLength(1)
    expect(await problems('useLayoutEffect(() => body.current!.scrollTo(0, 0), [tab])')).toHaveLength(1)
  })

  it('accepts a block body and a call that returns its own cleanup', async () => {
    expect(await problems('useEffect(() => {\n    body.current?.scrollTo({ top: 0 })\n  }, [tab])')).toEqual([])
    expect(await problems('useEffect(() => subscribe(tab), [tab])')).toEqual([])
    expect(await problems('useEffect(() => () => body.current?.blur(), [tab])')).toEqual([])
  })
}, 60_000)
