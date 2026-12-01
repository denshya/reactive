import { describe, expect, it } from "bun:test"

import { Batcher } from "../Batch"
import { ClosureSignal } from "../signal/ClosureSignal"


describe("ClosureSignal.Computed", () => {
  it("recomputes once per batch", () => {
    const a = new ClosureSignal.State(0)
    const b = new ClosureSignal.State(0)
    let runs = 0

    const computed = new ClosureSignal.Computed(() => {
      runs++
      return a.get() + b.get()
    })

    expect(computed.get()).toBe(0)
    expect(runs).toBe(1)

    Batcher.batch(() => {
      a.set(1)
      b.set(2)
    })

    expect(computed.get()).toBe(3)
    expect(runs).toBe(2)
  })
})
