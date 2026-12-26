import assert from "node:assert/strict"
import { test } from "node:test"

import { MAX_SHOWN, nextShown, PAGE_SIZE, readShown } from "./event-paging.ts"

test("the address can only ask for a sensible number of events", () => {
  for (const value of ["", "abc", "-1", "1.5", "0", "Infinity"])
    assert.equal(readShown(value), PAGE_SIZE)
  assert.equal(readShown("10"), PAGE_SIZE)
  assert.equal(readShown("150"), 150)
  assert.equal(readShown("1050"), MAX_SHOWN)
})

test("showing more never shows fewer, and ends with every event or the most we show", () => {
  for (const matching of [0, 1, 49, 50, 51, 100, 999, 1_000, 1_001, 5_000]) {
    let limit = PAGE_SIZE
    for (let next; (next = nextShown(limit, matching)); ) {
      const shown = readShown(String(next))
      assert(
        Math.min(shown, matching) > Math.min(limit, matching),
        `${matching} events: ${limit} shown, then ${shown}`
      )
      limit = shown
    }
    assert.equal(Math.min(limit, matching), Math.min(MAX_SHOWN, matching))
  }
})
