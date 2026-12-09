// Tests only (quiet-referrer.test.ts, buy-link.test.ts); the unit tests run in plain Node.

// A head that keeps meta tags, and every policy a tag set, in order (the browser applies a referrer
// tag when it is inserted or its content changes; removal changes nothing).
export function fakeHead() {
  const tags: { name: string; content: string }[] = []
  const policies: string[] = []
  const doc = {
    head: {
      appendChild(tag: { name: string; content: string }) {
        tags.push(tag)
        if (tag.name === "referrer") policies.push(tag.content)
        return tag
      },
    },
    createElement() {
      let content = ""
      const tag = {
        name: "",
        get content() { return content },
        set content(value: string) { content = value; if (tags.includes(tag) && tag.name === "referrer") policies.push(value) },
        remove() { tags.splice(tags.indexOf(tag), 1) },
      }
      return tag
    },
  }
  return { doc: doc as unknown as Pick<Document, "createElement" | "head">, tags, policies }
}
