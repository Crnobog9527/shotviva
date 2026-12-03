// Credit numbers on the org admin pages: thousands separators, a sign on changes. Client-safe.
const NUMBER = new Intl.NumberFormat('en-US')
export const num = (value: number) => NUMBER.format(value)
export const signed = (value: number) => (value > 0 ? `+${num(value)}` : num(value))
