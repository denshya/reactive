import { describe, expect, it } from "bun:test"

import { StateArray } from "@/state/StateArray"

import { State } from "../state/State"


describe("StateArray", () => {
  it("should return fromAsync", async () => {
    const { resolve, promise } = Promise.withResolvers<number[]>()

    const stateArray = StateArray.fromAsync(new State(promise))
    expect(stateArray.get()).toEqual([])

    resolve([1, 2, 3])
    await promise
    expect(stateArray.get()).toEqual([1, 2, 3])
  })

  it("should return fromAsync 2", async () => {
    const state = new State([1, 2, 3]).to(async x => x)
    const stateArray = StateArray.fromAsync(state)
    expect(stateArray.get()).toEqual([])

    await state.current
    expect(stateArray.get()).toEqual([1, 2, 3])
  })
})

describe("StateArray.to detachment", () => {
  it("detaches a fork from its array when its last subscriber leaves", () => {
    let calls = 0
    const source = new StateArray([1, 2, 3])
    const fork = source.to(values => { calls++; return values.length })

    const subscription = fork.subscribe(() => { })
    expect(fork.get()).toBe(3)

    source.push(4)
    expect(fork.get()).toBe(4)

    subscription.unsubscribe()
    const callsBefore = calls
    source.push(5)
    expect(calls).toBe(callsBefore)
    expect(fork.get()).toBe(5)
  })

  it("detaches a mapped array without subscribers and reads on demand", () => {
    let calls = 0
    const source = new StateArray([1, 2])
    const mapped = source.map(value => { calls++; return value * 10 })
    expect(calls).toBe(2)

    source.set([1, 2, 3])
    expect(calls).toBe(2)
    expect(mapped.get()).toEqual([10, 20, 30])

    const seen: number[][] = []
    const subscription = mapped.subscribe(value => seen.push(value))
    source.set([4])
    expect(seen).toEqual([[40]])
    subscription.unsubscribe()
  })
})
