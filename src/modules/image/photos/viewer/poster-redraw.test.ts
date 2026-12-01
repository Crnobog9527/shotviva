import { describe, expect, it } from 'vitest'

import { redrawJob } from './poster-redraw'

const redo = { templateId: 'poster-a', aspect: '9:16' as const, resolution: '2k' as const, credits: 120, setId: 'set-1', part: 2, jobId: 'job-1' }

// A redraw is paid from the pool the poster was paid from (2042), at any tier.
describe('redrawJob', () => {
  it('sends the poster\'s own pool as the choice: free at 2K, paid at 1K', () => {
    expect(redrawJob({ ...redo, pool: 'free' }, 'Poster A').body).toEqual({
      template_id: 'poster-a', input_key: null, expected_credits: 120,
      inputs: { copy: {}, aspect_ratio: '9:16', resolution: '2k' },
      poster: { set_id: 'set-1', part: 2, redraw_of: 'job-1' }, pool_choice: 'free',
    })
    expect(redrawJob({ ...redo, resolution: '1k', credits: 60, pool: 'paid' }, 'Poster A').body).toMatchObject({ pool_choice: 'paid', expected_credits: 60, inputs: { resolution: '1k' } })
  })
})
