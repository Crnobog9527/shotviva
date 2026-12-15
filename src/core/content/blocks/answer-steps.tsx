import type { AnswerSteps } from '../page-content'

// A question H2, its answer in the first sentence, then three numbered steps (SEO request #08):
// a real <ol> right after the first screen, so an AI answer can lift the question, the answer and
// the steps as one block. The same words go out as HowTo structured data (core/seo howToLd).
export function AnswerStepsSection({ steps }: { steps: AnswerSteps }) {
  return (
    <section className="mk-block mk-reveal" aria-labelledby="howto-h">
      <h2 className="mk-h2" id="howto-h">
        {steps.heading}
      </h2>
      <p className="mk-intro">{steps.answer}</p>
      <ol className="mk-howto">
        {steps.items.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  )
}
