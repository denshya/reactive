import { describe, expect, it } from "bun:test"

import { CallbackList } from "../CallbackList"


describe("CallbackList", () => {
  it("dispatches in insertion order", () => {
    const list = new CallbackList<number>()
    const seen: number[] = []

    list.add(value => seen.push(value + 1))
    list.add(value => seen.push(value + 2))
    list.dispatch(10)

    expect(seen).toEqual([11, 12])
  })

  it("removes callbacks independently", () => {
    const list = new CallbackList<number>()
    const seen: number[] = []
    const first = list.add(() => seen.push(1))
    const second = list.add(() => seen.push(2))

    list.remove(first)
    list.dispatch(0)
    expect(seen).toEqual([2])

    list.remove(second)
    expect(list.size).toBe(0)
    list.dispatch(0)
    expect(seen).toEqual([2])
  })

  it("skips callbacks removed during dispatch", () => {
    const list = new CallbackList<number>()
    const seen: number[] = []
    let second!: ReturnType<CallbackList<number>["add"]>

    list.add(() => {
      seen.push(1)
      list.remove(second)
    })
    second = list.add(() => seen.push(2))
    list.add(() => seen.push(3))

    list.dispatch(0)
    expect(seen).toEqual([1, 3])
  })

  it("visits callbacks added during dispatch", () => {
    const list = new CallbackList<number>()
    const seen: number[] = []
    let added = false

    list.add(() => {
      seen.push(1)
      if (added) return

      added = true
      list.add(() => seen.push(3))
    })
    list.add(() => seen.push(2))

    list.dispatch(0)
    expect(seen).toEqual([1, 2, 3])
  })

  it("keeps slots valid after compaction", () => {
    const list = new CallbackList<number>()
    const seen: number[] = []
    const slots = Array.from({ length: 100 }, (_, index) => list.add(() => seen.push(index)))

    for (let index = 0; index < 90; index++) list.remove(slots[index])
    list.add(() => seen.push(100))

    list.dispatch(0)

    expect(seen).toEqual([...Array.from({ length: 10 }, (_, index) => 90 + index), 100])
  })

  it("treats duplicate callbacks as independent registrations", () => {
    const list = new CallbackList<number>()
    let calls = 0
    const callback = () => calls++

    const first = list.add(callback)
    const second = list.add(callback)

    list.dispatch(0)
    expect(calls).toBe(2)

    list.remove(first)
    list.dispatch(0)
    expect(calls).toBe(3)

    list.remove(second)
    list.dispatch(0)
    expect(calls).toBe(3)
  })

  it("dispatches zero-argument payloads", () => {
    const list = new CallbackList<void>()
    let args: unknown[] = []

    list.add((...values: unknown[]) => args = values)
    list.dispatchEmpty()

    expect(args).toEqual([])
  })

  it("runs every callback when one throws, then rethrows that error", () => {
    const list = new CallbackList<number>()
    const seen: number[] = []
    const error = new Error("first")

    list.add(() => { throw error })
    list.add(value => seen.push(value))
    list.add(value => seen.push(value * 2))

    expect(() => list.dispatch(1)).toThrow(error)
    expect(seen).toEqual([1, 2])
  })

  it("throws an AggregateError when several callbacks throw", () => {
    const list = new CallbackList<void>()
    let after = false
    list.add(() => { throw new Error("a") })
    list.add(() => { throw new Error("b") })
    list.add(() => { after = true })

    let thrown: unknown
    try { list.dispatchEmpty() } catch (error) { thrown = error }
    expect(thrown).toBeInstanceOf(AggregateError)
    expect((thrown as AggregateError).errors.map(error => (error as Error).message)).toEqual(["a", "b"])
    expect(after).toBe(true)
  })
})
