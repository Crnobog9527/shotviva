import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Owner 2026-11-29: a home / landing series card shows no Phone / AI tags below md. CSS only, so the
// server HTML is unchanged. The picker dialog's and the stage's full-size pairs use other classes.
const css = readFileSync(join(process.cwd(), 'src/app/[locale]/(marketing)/marketing.css'), 'utf8')

describe('series card tags on phones', () => {
  it('hides them by default and shows them from md', () => {
    expect(css).toMatch(/\.mk-spair \.mk-tag \{ display: none; \}\s*@media \(min-width: 768px\) \{ \.mk-spair \.mk-tag \{ display: inline-flex; \} \}/)
  })
  it('hides them on a single-template card in a template rail the same way', () => {
    expect(css).toMatch(/\.mk-tpl \.mk-pair \.mk-tag \{ display: none; \}\s*@media \(min-width: 768px\) \{ \.mk-tpl \.mk-pair \.mk-tag \{ display: inline-flex; \} \}/)
  })
  it('leaves the picker dialog pair (mk-pair-lg) and the compare tags alone', () => {
    expect(css).not.toMatch(/\.mk-pair-lg \.mk-tag[^{]*\{[^}]*display: none/)
    expect(css).not.toMatch(/\.mk-compare \.mk-tag[^{]*\{[^}]*display: none/)
  })
})
