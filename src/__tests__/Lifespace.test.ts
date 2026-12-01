import { describe, expect, it } from "bun:test"

import { Lifespace } from "../lifespace"
import { Ownership } from "../ownership"
import { EventSignal } from "../signal/EventSignal"
import { State } from "../state/State"
import { StateArray } from "../state/StateArray"
import { StateMap } from "../state/StateMap"
import { StateRecord } from "../state/StateRecord"
import { StateReducer } from "../state/StateReducer"


const { local, action } = StateRecord

class RecordCounter extends StateRecord {
  @local accessor count = 0

  @action increment() { this.count++ }
}


describe("Lifespace", () => {
  it("subscribes while active and detaches on suspend", () => {
    using space = new Lifespace
    const source = new State(0)
    const seen: number[] = []

    space.hold(source, value => seen.push(value))

    source.set(1)
    expect(seen).toEqual([1])

    space.suspend()
    source.set(2)
    expect(seen).toEqual([1])

    space.resume()
    source.set(3)
    expect(seen).toEqual([1, 3])
  })

  it("replays the current value on resume", () => {
    using space = new Lifespace
    const source = new State(0)
    const seen: number[] = []

    space.hold(source, value => seen.push(value), { replay: true })

    source.set(1)
    space.suspend()
    source.set(2)
    space.resume()

    expect(seen).toEqual([1, 2])
  })

  it("does not replay when replay is disabled", () => {
    using space = new Lifespace
    const source = new State(0)
    const seen: number[] = []

    space.hold(source, value => seen.push(value), { replay: false })

    source.set(1)
    space.suspend()
    source.set(2)
    space.resume()
    source.set(3)

    expect(seen).toEqual([1, 3])
  })

  it("removes a registration on manual unsubscribe", () => {
    using space = new Lifespace
    const source = new State(0)
    const seen: number[] = []

    const subscription = space.hold(source, value => seen.push(value), { replay: true })
    subscription.unsubscribe()

    space.suspend()
    source.set(1)
    space.resume()
    source.set(2)

    expect(seen).toEqual([])
  })

  it("does not resurrect work after dispose while suspended", () => {
    const space = new Lifespace
    const source = new State(0)
    const seen: number[] = []

    space.hold(source, value => seen.push(value), { replay: true })
    source.set(1)

    space.suspend()
    space.dispose()
    space.resume()

    source.set(2)
    expect(seen).toEqual([1])
  })

  it("registers ambient subscriptions and replays them on resume", () => {
    using space = new Lifespace
    const source = new State(0)
    const seen: number[] = []

    {
      using _ = State.lifespace.delegate(space)
      source.subscribe(value => seen.push(value))
    }

    source.set(1)
    space.suspend()
    source.set(2)
    space.resume()

    expect(seen).toEqual([1, 2])
  })

  it("keeps an opt-out subscription out of the space", () => {
    using space = new Lifespace
    const source = new State(0)
    const seen: number[] = []
    let subscription!: { unsubscribe(): void }

    {
      using _ = State.lifespace.delegate(space)
      subscription = source.subscribe(value => seen.push(value), { revivable: false })
    }

    space.suspend()
    source.set(1)
    subscription.unsubscribe()

    expect(seen).toEqual([1])
  })

  it("does not replay event signals on resume", () => {
    using space = new Lifespace
    const event = new EventSignal(0)
    const seen: number[] = []

    {
      using _ = State.lifespace.delegate(space)
      event.subscribe(value => seen.push(value))
    }

    event.set(1)
    space.suspend()
    event.set(2)
    space.resume()
    event.set(3)

    expect(seen).toEqual([1, 3])
  })

  it("pauses and resumes captured states", () => {
    using space = new Lifespace
    const source = new State(1)
    let doubled!: State<number>

    {
      using _ = State.lifespace.delegate(space)
      doubled = State.capture(() => source.use() * 2)
    }

    expect(doubled.get()).toBe(2)
    source.set(2)
    expect(doubled.get()).toBe(4)

    space.suspend()
    source.set(3)
    expect(doubled.get()).toBe(4)

    space.resume()
    expect(doubled.get()).toBe(6)
  })

  it("pauses and resumes combined states", () => {
    using space = new Lifespace
    const left = new State(1)
    const right = new State(2)
    let sum!: State<number>

    {
      using _ = State.lifespace.delegate(space)
      sum = State.combine([left, right], (left, right) => left + right)
    }

    left.set(3)
    expect(sum.get()).toBe(5)

    space.suspend()
    left.set(4)
    expect(sum.get()).toBe(5)

    space.resume()
    expect(sum.get()).toBe(6)
  })

  it("pauses and resumes arrays built from a source", () => {
    using space = new Lifespace
    const source = new State([1])
    let list!: StateArray<number>

    {
      using _ = State.lifespace.delegate(space)
      list = StateArray.from(source)
    }

    source.set([2])
    expect(list.get()).toEqual([2])

    space.suspend()
    source.set([3])
    expect(list.get()).toEqual([2])

    space.resume()
    expect(list.get()).toEqual([3])
  })

  it("restores the previous ambient space after a nested delegate", () => {
    const outer = new Lifespace
    const inner = new Lifespace
    const source = new State(0)
    let outerCalls = 0
    let innerCalls = 0

    {
      using _ = State.lifespace.delegate(outer)
      source.subscribe(() => outerCalls++)

      {
        using _ = State.lifespace.delegate(inner)
        source.subscribe(() => innerCalls++)
      }
    }

    inner.suspend()
    source.set(1)
    expect(outerCalls).toBe(1)
    expect(innerCalls).toBe(0)

    inner.resume()
    expect(innerCalls).toBe(1)

    outer.suspend()
    source.set(2)
    expect(outerCalls).toBe(1)
    expect(innerCalls).toBe(2)

    outer.dispose()
    inner.dispose()
  })

  it("disposes with its owner", () => {
    using owner = new Ownership
    using space = new Lifespace(true, owner)
    const source = new State(0)
    const seen: number[] = []

    space.hold(source, value => seen.push(value))
    source.set(1)

    owner.dispose()
    source.set(2)
    space.resume()
    source.set(3)

    expect(seen).toEqual([1])
  })

  it("follows an external active state", () => {
    using space = new Lifespace
    const active = new State(true)
    using surfaced = new Lifespace(active)
    const source = new State(0)
    const seen: number[] = []

    surfaced.hold(source, value => seen.push(value), { replay: true })
    source.set(1)

    active.set(false)
    source.set(2)
    active.set(true)

    expect(seen).toEqual([1, 2])
  })

  it("pauses and resumes state records", () => {
    using space = new Lifespace
    const record = new RecordCounter
    const seen: number[] = []

    {
      using _ = State.lifespace.delegate(space)
      record.subscribe(value => seen.push(value.count))
    }

    record.set({ count: 1 })
    expect(seen).toEqual([1])

    space.suspend()
    record.set({ count: 2 })
    expect(seen).toEqual([1])

    space.resume()
    expect(seen).toEqual([1, 2])
  })

  it("pauses and resumes record actions", () => {
    using space = new Lifespace
    const record = new RecordCounter
    let calls = 0

    {
      using _ = State.lifespace.delegate(space)
      record.onAction(action => { if (action.name === "increment") calls++ })
    }

    record.increment()
    space.suspend()
    record.increment()
    space.resume()
    record.increment()

    expect(calls).toBe(2)
  })

  it("pauses and resumes state maps", () => {
    using space = new Lifespace
    const map = new StateMap<string, number>([["a", 1]])
    const seen: number[] = []

    {
      using _ = State.lifespace.delegate(space)
      map.subscribe(value => seen.push(value.get("a")!))
    }

    map.set("a", 2)
    space.suspend()
    map.set("a", 3)
    space.resume()

    expect(seen).toEqual([2, 3])
  })

  it("pauses and resumes reducer actions", () => {
    using space = new Lifespace
    const reducer = new StateReducer<number, void>(state => state + 1, 0)
    const seen: number[] = []

    {
      using _ = State.lifespace.delegate(space)
      reducer.onAction(() => seen.push(reducer.get()))
    }

    reducer.dispatch()
    space.suspend()
    reducer.dispatch()
    space.resume()
    reducer.dispatch()

    expect(seen).toEqual([1, 3])
  })
})
