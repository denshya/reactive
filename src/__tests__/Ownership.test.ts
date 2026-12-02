import { describe, expect, it } from "bun:test"

import { State } from "../state/State"
import { StateArray } from "../state/StateArray"


describe("State.ownership", () => {
  it("reads a delegated owner's signal only when work registers", () => {
    let reads = 0
    const controller = new AbortController()
    const owner = { get signal() { reads++; return controller.signal } }
    const state = new State(0)
    const seen: number[] = []

    {
      using _ = State.ownership.delegate(owner)
      expect(reads).toBe(0)
      state.subscribe(value => seen.push(value))
    }

    expect(reads).toBeGreaterThan(0)
    controller.abort()
    state.set(1)
    expect(seen).toEqual([])
  })

  it("delegates an ambient owner without aborting it", () => {
    const owner = new AbortController()
    const state = new State(0)
    const seen: number[] = []

    {
      using _ = State.ownership.delegate(owner)
      state.subscribe(value => seen.push(value))
    }

    state.set(1)
    expect(seen).toEqual([1])
    expect(owner.signal.aborted).toBe(false)

    owner.abort()
    state.set(2)
    expect(seen).toEqual([1])
  })
})


describe("State subscription ownership", () => {
  it("releases an explicit owner subscription on abort", () => {
    const state = new State(0)
    const controller = new AbortController()
    const seen: number[] = []

    state.subscribe(value => seen.push(value), { signal: controller.signal })
    state.set(1)
    controller.abort()
    state.set(2)

    expect(seen).toEqual([1])
  })

  it("runs the current value with subscribeAndRun", () => {
    const state = new State(1)
    const seen: number[] = []
    const subscription = state.subscribeAndRun(value => seen.push(value))

    state.set(2)
    subscription.unsubscribe()
    state.set(3)

    expect(seen).toEqual([1, 2])
  })

  it("keeps subscribeImmediate as a deprecated alias", () => {
    const state = new State(1)
    const seen: number[] = []
    const subscription = state.subscribeImmediate(value => seen.push(value))

    state.set(2)
    subscription.unsubscribe()

    expect(seen).toEqual([1, 2])
  })

  it("skips the initial callback when the owner is already aborted", () => {
    const state = new State(1)
    const controller = new AbortController()
    controller.abort()

    let called = false
    state.subscribeAndRun(() => called = true, { signal: controller.signal })

    expect(called).toBe(false)
  })

  it("applies an ambient owner to subscriptions", () => {
    const state = new State(0)
    const controller = new AbortController()
    const seen: number[] = []

    {
      using _ = State.ownership.delegate({ signal: controller.signal })
      state.subscribe(value => seen.push(value))
    }

    state.set(1)
    controller.abort()
    state.set(2)

    expect(seen).toEqual([1])
  })

  it("restores the previous ambient owner", () => {
    const state = new State(0)
    const outer = new AbortController()
    const inner = new AbortController()
    const seen: string[] = []

    {
      using _ = State.ownership.delegate({ signal: outer.signal })
      state.subscribe(() => seen.push("outer"))

      {
        using _ = State.ownership.delegate({ signal: inner.signal })
        state.subscribe(() => seen.push("inner"))
      }

      state.subscribe(() => seen.push("outer-after"))
    }

    state.set(1)
    expect(seen).toEqual(["outer", "inner", "outer-after"])

    inner.abort()
    state.set(2)
    expect(seen).toEqual(["outer", "inner", "outer-after", "outer", "outer-after"])

    outer.abort()
    state.set(3)
    expect(seen.length).toBe(5)
  })

  it("prefers an explicit owner over the ambient owner", () => {
    const state = new State(0)
    const ambient = new AbortController()
    const explicit = new AbortController()
    const seen: number[] = []

    using _ = State.ownership.delegate({ signal: ambient.signal })
    state.subscribe(value => seen.push(value), { signal: explicit.signal })

    explicit.abort()
    state.set(1)
    ambient.abort()
    state.set(2)

    expect(seen).toEqual([])
  })

  it("applies an ambient owner to static Signal.subscribe", () => {
    const state = new State(0)
    const controller = new AbortController()
    const seen: number[] = []

    {
      using _ = State.ownership.delegate({ signal: controller.signal })
      State.subscribe(state, value => seen.push(value))
    }

    state.set(1)
    controller.abort()
    state.set(2)

    expect(seen).toEqual([1])
  })

  it("prefers an explicit owner through static Signal.subscribe", () => {
    const state = new State(0)
    const ambient = new AbortController()
    const explicit = new AbortController()
    const seen: number[] = []

    using _ = State.ownership.delegate({ signal: ambient.signal })
    State.subscribe(state, value => seen.push(value), { signal: explicit.signal })

    explicit.abort()
    state.set(1)
    ambient.abort()
    state.set(2)

    expect(seen).toEqual([])
  })

  it("applies an explicit owner to StateArray.from", () => {
    const source = new State<number[] | null>([1])
    const controller = new AbortController()
    const list = StateArray.from(source, { signal: controller.signal })

    source.set([2])
    expect(list.get()).toEqual([2])

    controller.abort()
    source.set([3])
    expect(list.get()).toEqual([2])
  })
})


describe("State capture ownership", () => {
  it("stops tracking when the owner aborts", () => {
    const source = new State(1)
    const controller = new AbortController()
    const doubled = State.capture(() => source.use() * 2, { signal: controller.signal })

    expect(doubled.get()).toBe(2)

    source.set(2)
    expect(doubled.get()).toBe(4)

    controller.abort()
    source.set(3)
    expect(doubled.get()).toBe(4)
  })

  it("uses the ambient owner", () => {
    const source = new State(1)
    const controller = new AbortController()
    let doubled!: State<number>

    {
      using _ = State.ownership.delegate({ signal: controller.signal })
      doubled = State.capture(() => source.use() * 2)
    }

    source.set(2)
    expect(doubled.get()).toBe(4)

    controller.abort()
    source.set(3)
    expect(doubled.get()).toBe(4)
  })
})
