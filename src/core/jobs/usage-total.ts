import type { ProviderUsage } from './provider-usage'

// Usage over several tries of one job (an automatic retry after a passing fault, 2026-12-09): a
// try the vendor billed before it failed (Ark bills an image it made even when the answer never
// arrived) still costs money, so the job's cost_usd is the sum of every billed try. Counts and
// money add up; flags, ids and the exchange rate come from the latest try.

const ADDITIVE = [
  'prompt_tokens', 'completion_tokens', 'cost', 'upstream_inference_cost', 'estimated_cost_usd',
  'input_text_tokens', 'input_image_tokens', 'output_tokens', 'decision_input_tokens', 'decision_output_tokens',
  'generated_images', 'input_images', 'list_cost_cny', 'list_cost_usd',
] as const satisfies readonly (keyof ProviderUsage)[]

const MONEY = new Set<string>(['cost', 'upstream_inference_cost', 'estimated_cost_usd', 'list_cost_cny', 'list_cost_usd'])

const round6 = (value: number) => Math.round(value * 1e6) / 1e6

// A try that cost nothing: no image made, no tokens, no money.
export function billed(usage: ProviderUsage | null | undefined): usage is ProviderUsage {
  if (!usage) return false
  return ADDITIVE.some((key) => key !== 'input_images' && typeof usage[key] === 'number' && (usage[key] as number) > 0)
}

export function totalUsage(earlier: readonly ProviderUsage[], last: ProviderUsage | null): ProviderUsage | null {
  const parts = [...earlier.filter(billed), ...(last ? [last] : [])]
  if (parts.length <= 1) return parts[0] ?? last
  const total: ProviderUsage = { ...parts.at(-1)! }
  for (const key of ADDITIVE) {
    const values = parts.map((part) => part[key]).filter((value): value is number => typeof value === 'number')
    if (!values.length) continue
    const sum = values.reduce((a, b) => a + b, 0)
    ;(total as Record<string, unknown>)[key] = MONEY.has(key) ? round6(sum) : sum
  }
  return total
}
