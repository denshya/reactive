import { describe, expect, it } from "bun:test"

import { State } from "../state/State"
import { StateRecord, type StateRecordAction } from "../state/StateRecord"


const { local, action } = StateRecord


class Counter extends StateRecord {
  @local accessor count = 0
  @local accessor label: string = "counter"

  @action increment() {
    this.count++
    this.label = "incremented"
    return this.count
  }

  @action add(amount: number) {
    this.count += amount
  }
}

class Plain extends StateRecord {
  @local count = 0
}

class Named extends StateRecord {
  @local accessor name = "unnamed"
}

class Aged extends Named {
  @local accessor age = 1
}

class Legacy extends StateRecord {
  declare count: number

  constructor() {
    super()
    this.count = 0
  }

  increment() { this.count++ }
}
StateRecord.local(Legacy.prototype, "count")
Object.defineProperty(Legacy.prototype, "increment", StateRecord.action(Legacy.prototype, "increment", Object.getOwnPropertyDescriptor(Legacy.prototype, "increment")!))


describe("StateRecord", () => {
  it("starts with declared field values", () => {
    const counter = new Counter()
    expect(counter.count).toBe(0)
    expect(counter.label).toBe("counter")
  })

  it("returns a snapshot of fields without methods", () => {
    const counter = new Counter()
    const snapshot = counter.get()

    expect(snapshot).toEqual({ count: 0, label: "counter" })
    expect("increment" in snapshot).toBe(false)
  })

  it("writes fields plainly and notifies once per write", () => {
    const counter = new Counter()
    const values: unknown[] = []

    counter.subscribe(value => values.push(value))
    counter.count = 1
    counter.label = "x"

    expect(values).toEqual([
      { count: 1, label: "counter" },
      { count: 1, label: "x" }
    ])
  })

  it("does not notify when a field keeps its value", () => {
    const counter = new Counter()
    let calls = 0

    counter.subscribe(() => calls++)
    counter.count = 0

    expect(calls).toBe(0)
  })

  it("applies a partial snapshot with set", () => {
    const counter = new Counter()
    let calls = 0

    counter.subscribe(() => calls++)
    counter.set({ count: 5, label: "next" })

    expect(counter.get()).toEqual({ count: 5, label: "next" })
    expect(calls).toBe(1)
  })

  it("applies a reducer function with set", () => {
    const counter = new Counter()

    counter.set(state => ({ count: state.count + 2 }))

    expect(counter.count).toBe(2)
  })

  it("exposes per-field state through $", () => {
    const counter = new Counter()
    const count = counter.$.count
    const values: number[] = []

    count.subscribe(value => values.push(value))
    counter.count = 3

    expect(count.get()).toBe(3)
    expect(values).toEqual([3])
    expect(counter.$.count).toBe(count)
  })

  it("writes through $ back into the record", () => {
    const counter = new Counter()
    const values: unknown[] = []

    counter.subscribe(value => values.push(value))
    counter.$.count.set(4)

    expect(counter.count).toBe(4)
    expect(values).toEqual([{ count: 4, label: "counter" }])
  })

  it("supports an updater through $", () => {
    const counter = new Counter()

    counter.$.count.set(current => current + 1)

    expect(counter.count).toBe(1)
  })

  it("runs an action in one batch and reports it", () => {
    const counter = new Counter()
    const actions: StateRecordAction[] = []
    const values: unknown[] = []

    counter.onAction(action => actions.push(action))
    counter.subscribe(value => values.push(value))
    counter.increment()

    expect(counter.get()).toEqual({ count: 1, label: "incremented" })
    expect(values).toHaveLength(1)
    expect(actions).toEqual([{ name: "increment", args: [] }])
  })

  it("reports action arguments", () => {
    const counter = new Counter()
    const actions: StateRecordAction[] = []

    counter.onAction(action => actions.push(action))
    counter.add(5)

    expect(counter.count).toBe(5)
    expect(actions).toEqual([{ name: "add", args: [5] }])
  })

  it("serializes only fields", () => {
    const counter = new Counter()
    counter.count = 2

    expect(JSON.parse(JSON.stringify(counter))).toEqual({ count: 2, label: "counter" })
  })

  it("hydrates from JSON", () => {
    const counter = Counter.fromJSON({ count: 7 })

    expect(counter.count).toBe(7)
    expect(counter.label).toBe("counter")
  })

  it("includes inherited fields", () => {
    const person = new Aged()

    expect(person.get()).toEqual({ name: "unnamed", age: 1 })
    person.set({ name: "Jane", age: 30 })
    expect(person.get()).toEqual({ name: "Jane", age: 30 })
  })

  it("tracks field reads inside State.capture", () => {
    const counter = new Counter()
    const doubled = State.capture(() => counter.count * 2)

    counter.count = 3

    expect(doubled.get()).toBe(6)
  })

  it("tracks the whole record through use", () => {
    const counter = new Counter()
    const doubled = State.capture(() => counter.use().count * 2)

    counter.count = 3

    expect(doubled.get()).toBe(6)
  })

  it("derives state with select", () => {
    const counter = new Counter()
    const doubled = counter.select(state => state.count * 2)
    const values: number[] = []

    doubled.subscribe(value => values.push(value))
    counter.count = 3

    expect(doubled.get()).toBe(6)
    expect(values).toEqual([6])
  })

  it("supports Symbol.subscribe", () => {
    const counter = new Counter()
    const values: unknown[] = []

    counter[Symbol.subscribe](value => values.push(value))
    counter.count = 1

    expect(values).toHaveLength(1)
  })

  it("exposes a read-only view", () => {
    const counter = new Counter()
    const readonly = counter.readonly
    const values: unknown[] = []

    readonly.subscribe(value => values.push(value))
    counter.count = 2

    expect(readonly.get()).toEqual({ count: 2, label: "counter" })
    expect(values).toHaveLength(1)
  })

  it("supports a standard field decorator without accessor", () => {
    const plain = new Plain()

    expect(plain.count).toBe(0)
    plain.count = 3
    expect(plain.get()).toEqual({ count: 3 })
  })

  it("still supports the legacy decorator signature", () => {
    const legacy = new Legacy()
    const actions: StateRecordAction[] = []

    legacy.onAction(action => actions.push(action))
    legacy.increment()

    expect(legacy.count).toBe(1)
    expect(legacy.get()).toEqual({ count: 1 })
    expect(actions).toEqual([{ name: "increment", args: [] }])
  })
})
