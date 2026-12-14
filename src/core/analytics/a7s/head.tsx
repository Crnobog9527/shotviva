import { A7S_FILTER, A7S_MASK_PATHS, A7S_SCRIPT_SRC, A7S_SITE, a7sFilterSource } from './config'

// The A7s tag (https://a7s.ai/agent.md), once, in the root layout's <head>, in the order given:
// the queue stub, then the deferred tracker. Between them, the filter the tracker's
// data-before-send names (config.ts a7sFilterSource), so it exists before the tracker runs.
// The stub is A7s's own line, verbatim.
const STUB = 'window.a7s=window.a7s||function(){(window.a7s.q=window.a7s.q||[]).push(arguments)};'

export function A7sHead() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STUB }} />
      <script dangerouslySetInnerHTML={{ __html: a7sFilterSource() }} />
      <script
        defer
        data-site={A7S_SITE}
        data-scroll-depth=""
        data-outbound-links=""
        data-url-privacy="standard"
        data-mask-paths={A7S_MASK_PATHS}
        data-before-send={A7S_FILTER}
        referrerPolicy="no-referrer"
        src={A7S_SCRIPT_SRC}
      />
    </>
  )
}
