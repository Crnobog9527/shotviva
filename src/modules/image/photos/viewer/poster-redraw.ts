import type { StartInput } from '../../generation/job-store'
import type { PosterWork } from '../poster-work'

// Redraw: the same poster of the same set as one more ordinary job (ARCHITECTURE §5.3), paid from
// the pool the poster itself was paid from, sent as the choice (2042). Without it the server would
// fall back to the tier rule (1996): a free 2K poster's redraw refused, a paid 1K one charged to
// free credits, a set made on free credits redrawn on paid ones without asking.
export function redrawJob(redo: PosterWork['redo'], templateName: string): StartInput {
  return {
    templateId: redo.templateId, templateName, resolution: redo.resolution, aspect: redo.aspect, credits: redo.credits, inputKey: null, batchId: undefined,
    body: {
      template_id: redo.templateId, input_key: null, expected_credits: redo.credits,
      inputs: { copy: {}, aspect_ratio: redo.aspect, resolution: redo.resolution },
      poster: { set_id: redo.setId, part: redo.part, redraw_of: redo.jobId }, pool_choice: redo.pool,
    },
  }
}
