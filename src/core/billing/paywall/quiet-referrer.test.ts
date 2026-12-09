import { describe, expect, it } from "vitest"

import { quietReferrer } from "./quiet-referrer"
import { fakeHead } from "./test-head"

describe("quietReferrer", () => {
  it("sends the origin only until undone, then the browser's default again", () => {
    const { doc, tags, policies } = fakeHead()
    const undo = quietReferrer(doc)
    expect(tags).toEqual([expect.objectContaining({ name: "referrer", content: "origin" })])
    undo()
    expect(tags).toEqual([])
    expect(policies).toEqual(["origin", "strict-origin-when-cross-origin"])
  })

  it("never no-referrer, which would send Origin: null on POSTs", () => {
    const { doc, policies } = fakeHead()
    quietReferrer(doc)()
    expect(policies).not.toContain("no-referrer")
  })

  it("does nothing without a document (server render)", () => {
    expect(() => quietReferrer(undefined)()).not.toThrow()
  })
})
