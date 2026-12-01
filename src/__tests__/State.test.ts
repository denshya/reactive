
// tests/State.test.ts
import { describe, expect, it } from "bun:test"

import { State } from "../state/State"

describe("State", () => {
  it("should initialize with a value", () => {
    const state = new State(42)
    expect(state.get()).toBe(42)
  })

  it("should update value via set()", () => {
    const state = new State("a")
    state.set("b")
    expect(state.get()).toBe("b")
  })

  it("should notify subscribers on set()", () => {
    const state = new State(0)
    let called = 0
    state.subscribe(() => called++)
    state.set(1)
    state.set(2)
    state.set(3)
    expect(called).toBe(3)
  })

  it("should anyway notify if value is unchanged", () => {
    const s = new State("x")
    let called = 0
    s.subscribe(() => called++)
    s.set("x")
    expect(called).toBe(1)
  })

  it("should not notify child from `to` method if parent state is changed", () => {
    const parent = new State("x")
    const child = parent.to(x => x)

    let called = 0
    child.subscribe(() => called++)
    parent.set("x")
    expect(called).toBe(0)
  })

  it("should support derived state via capture()", () => {
    const a = new State(2)
    const b = new State(3)
    const sum = State.capture(() => a.use() + b.use())

    expect(sum.get()).toBe(5)
    a.set(4)
    expect(sum.get()).toBe(7)
  })

  it("should support subscription to derived state", () => {
    const a = new State(1)
    const b = new State(2)
    const sum = State.capture(() => a.use() + b.use())
    let result = 0
    sum.subscribe(x => result = x)
    a.set(3)
    expect(result).toBe(5)
  })

  it("should unsubscribe correctly", () => {
    const state = new State(10)
    let count = 0
    const sub = state.subscribe(() => count++)
    state.set(20)
    sub.unsubscribe()
    state.set(30)
    expect(count).toBe(1)
  })

  it("should allow multiple subscribers", () => {
    const state = new State(0)

    let a = 0
    let b = 0

    state.subscribe(x => a = x)
    state.subscribe(x => b = x * 2)

    state.set(5)

    expect(a).toBe(5)
    expect(b).toBe(10)
  })

  it("should create State from state-, observable-like, plain values", () => {
    // Plain.
    expect(State.from<number>(0)).toEqual(new State<number>(0))
    expect(State.from<never[]>([])).toEqual(new State<never[]>([]))
    expect(State.from<{}>({})).toEqual(new State<{}>({}))
    // State.
    expect(State.from(new State({}))).toEqual(new State({}))
    // State-like
    expect(State.from({ get: () => ({}) })).toEqual(new State({}))
    // Observable-like
    const _testState = new State<object | undefined>(undefined)
    const observableLike = { subscribe: _testState.subscribe.bind(_testState) }

    const subscribeState = State.from(observableLike)
    expect(subscribeState).toEqual(new State<object | undefined>(undefined))
    _testState.set({ foo: "bar" })
    expect(subscribeState).toEqual(new State<object | undefined>({ foo: "bar" }))
  })

  it("should capture next value with `Promise`", async () => {
    const state = new State(0)
    expect(state.current).toBe(0)

    setTimeout(() => state.set(1))

    const upcoming = await state.upcoming
    expect(upcoming).toBe(1)
  })

  it("should set from transformed source (sets)", async () => {
    const pointerX = new State(0)
    const event = new State({ x: 0 })

    event.sets(pointerX.from(event => event.x))
    event.set({ x: 1 })
    expect(pointerX.current).toBe(1)
  })
  it("should set from transformed source (subscribe)", async () => {
    const pointerX = new State(0)
    const event = new State({ x: 0 })

    event.subscribe(pointerX.from(event => event.x))
    event.set({ x: 1 })
    expect(pointerX.current).toBe(1)
  })
})

describe("State.remap", () => {
  it("keeps unmatched values unchanged", () => {
    const theme = new State<"light" | "dark">("light")
    const icon = theme.remap({ dark: "lu-sun" })

    expect(icon.get()).toBe("light")
    theme.set("dark")
    expect(icon.get()).toBe("lu-sun")
  })

  it("uses `default` for unmatched values", () => {
    const theme = new State<"light" | "dark">("light")
    const icon = theme.remap({ dark: "lu-sun", default: "lu-moon" })

    expect(icon.get()).toBe("lu-moon")
    theme.set("dark")
    expect(icon.get()).toBe("lu-sun")
  })

  it("tracks reactive case values", () => {
    const preference = new State<"system" | "dark">("system")
    const systemTheme = new State<"light" | "dark">("light")
    const resolved = preference.remap({ system: systemTheme, default: "dark" })

    expect(resolved.get()).toBe("light")
    systemTheme.set("dark")
    expect(resolved.get()).toBe("dark")
  })

  it("tracks only the selected case value", () => {
    const preference = new State<"system" | "dark">("system")
    const systemTheme = new State<"light" | "dark">("light")
    const resolved = preference.remap({ system: systemTheme, default: "dark" })
    const seen: string[] = []

    resolved.subscribe(value => seen.push(value))
    systemTheme.set("dark")
    expect(resolved.get()).toBe("dark")

    preference.set("dark")
    const calls = seen.length
    systemTheme.set("light")

    expect(resolved.get()).toBe("dark")
    expect(seen.length).toBe(calls)
  })

  it("tracks a reactive default", () => {
    const fallback = new State("lu-moon")
    const theme = new State<"light" | "dark">("light")
    const icon = theme.remap({ dark: "lu-sun", default: fallback })

    expect(icon.get()).toBe("lu-moon")
    fallback.set("lu-star")
    expect(icon.get()).toBe("lu-star")
  })

  it("treats an own `undefined` case as a match", () => {
    const theme = new State<"light" | "dark">("light")
    const icon = theme.remap({ light: undefined, default: "lu-moon" })

    expect(icon.get()).toBeUndefined()
  })

  it("ignores inherited properties", () => {
    const value = new State<string>("toString")
    const mapped = value.remap({})

    expect(mapped.get()).toBe("toString")
  })

  it("calls function case values as getters", () => {
    const theme = new State<"light" | "dark">("light")
    const icon = theme.remap({ light: () => "lu-sun", default: "lu-moon" })

    expect(icon.get()).toBe("lu-sun")
  })

  it("does not notify when the resolved value is unchanged", () => {
    const theme = new State<"light" | "dark">("light")
    const icon = theme.remap({ dark: "lu-moon", default: "lu-moon" })
    let calls = 0

    icon.subscribe(() => calls++)
    theme.set("dark")

    expect(calls).toBe(0)
  })

  it("uses `default` as both the `default` case and the fallback", () => {
    const theme = new State<"default" | "dark">("dark")
    const icon = theme.remap({ default: "lu-moon", dark: "lu-sun" })

    expect(icon.get()).toBe("lu-sun")
    theme.set("default")
    expect(icon.get()).toBe("lu-moon")
  })
})

describe("State.to detachment", () => {
	it("detaches a fork from its source when its last subscriber leaves", () => {
		let calls = 0
		const source = new State(1)
		const fork = source.to(value => { calls++; return value * 2 })

		const first = fork.subscribe(() => { })
		expect(fork.get()).toBe(2)

		source.set(3)
		expect(fork.get()).toBe(6)

		first.unsubscribe()
		const callsBefore = calls
		source.set(10)
		expect(calls).toBe(callsBefore) // Detached — the source no longer runs the predicate.
		expect(fork.get()).toBe(20) // Reads from the source on demand.

		const seen: number[] = []
		const second = fork.subscribe(value => seen.push(value))
		source.set(11)
		expect(seen).toEqual([22]) // Attached again.
		second.unsubscribe()
	})

	it("keeps a value that was set on a detached fork until the source changes", () => {
		const source = new State(1)
		const fork = source.to(value => value * 2)

		fork.set(15)
		expect(fork.get()).toBe(15)
		source.set(4)
		expect(fork.get()).toBe(8)
	})

	it("reads through nested detached forks", () => {
		const source = new State(1)
		const first = source.to(value => value * 2)
		const second = first.to(value => value + 1)

		expect(second.get()).toBe(3)
		source.set(4)
		expect(second.get()).toBe(9)
	})

	it("creates a nested fork from a detached source without a stale initial value", () => {
		const source = new State(1)
		const first = source.to(value => value * 2)

		source.set(4)
		const second = first.to(value => value + 1)

		expect(second.get()).toBe(9)
	})

	it("applies an updater to the current value of a detached fork", () => {
		const source = new State(1)
		const fork = source.to(value => value * 2)

		fork.set(value => value + 1)
		expect(fork.get()).toBe(3)

		source.set(4)
		expect(fork.get()).toBe(8)
	})

	it("evaluates a predicate against the current value of a detached fork", () => {
		const source = new State(1)
		const fork = source.to(value => value * 2)
		const large = fork.is(value => value > 5)

		source.set(4)
		expect(large.get()).toBe(true)
	})

	it("keeps a fork subscribed while it has subscribers", () => {
		const source = new State(1)
		const fork = source.to(value => value * 2)

		const keep = fork.subscribe(() => { })
		const drop = fork.subscribe(() => { })
		drop.unsubscribe()

		source.set(5)
		expect(fork.get()).toBe(10)
		keep.unsubscribe()
	})

	it("keeps notifying later subscribers when one throws", () => {
		const state = new State("a")
		const seen: string[] = []
		const error = new Error("subscriber")

		state.subscribe(() => { throw error })
		state.subscribe(value => seen.push(value))

		expect(() => state.set("b")).toThrow(error)
		expect(seen).toEqual(["b"])
		expect(state.get()).toBe("b")
	})
})
