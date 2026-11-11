import { describe, expect, it } from "bun:test"

import { State } from "../state/State"
import { StateReducer } from "../state/StateReducer"


type CounterAction = { type: "increment" } | { type: "set", value: number }

function createCounter(initial = 0, equals?: (previous: number, next: number) => boolean) {
  return new StateReducer<number, CounterAction>((state, action) => {
    if (action.type === "increment") return state + 1
    return action.value
  }, initial, { equals })
}

describe("StateReducer", () => {
  it("starts with the initial state", () => {
    const counter = createCounter(5)
    expect(counter.get()).toBe(5)
    expect(counter.current).toBe(5)
  })

  it("folds an action through the reducer", () => {
    const counter = createCounter()
    expect(counter.dispatch({ type: "increment" })).toBe(1)
    expect(counter.dispatch({ type: "set", value: 10 })).toBe(10)
    expect(counter.get()).toBe(10)
  })

  it("notifies state subscribers when the state changes", () => {
    const counter = createCounter()
    const values: number[] = []

    counter.subscribe(value => values.push(value))
    counter.dispatch({ type: "increment" })
    counter.dispatch({ type: "increment" })

    expect(values).toEqual([1, 2])
  })

  it("does not notify when the reducer returns an equal state", () => {
    const counter = new StateReducer<number, void>(state => state, 0)
    let calls = 0

    counter.subscribe(() => calls++)
    counter.dispatch()

    expect(calls).toBe(0)
  })

  it("uses the provided equality", () => {
    type StateShape = { value: number }
    const reducer = new StateReducer<StateShape, { value: number }>(
      (state, action) => ({ value: action.value }),
      { value: 0 },
      { equals: (previous, next) => previous.value === next.value }
    )
    let calls = 0

    reducer.subscribe(() => calls++)
    reducer.dispatch({ value: 1 })
    reducer.dispatch({ value: 1 })
    reducer.dispatch({ value: 2 })

    expect(calls).toBe(2)
  })

  it("reports every action, including equal transitions", () => {
    const counter = new StateReducer<number, CounterAction>((state, action) => {
      if (action.type === "increment") return state + 1
      return state
    }, 0)
    const actions: CounterAction[] = []

    counter.onAction(action => actions.push(action))
    counter.dispatch({ type: "increment" })
    counter.dispatch({ type: "set", value: 5 })

    expect(actions).toEqual([{ type: "increment" }, { type: "set", value: 5 }])
  })

  it("runs action listeners after the state update", () => {
    const counter = createCounter()
    const seen: number[] = []

    counter.onAction(() => seen.push(counter.get()))
    counter.dispatch({ type: "increment" })

    expect(seen).toEqual([1])
  })

  it("collapses notifications inside a batch", () => {
    const counter = createCounter()
    const values: number[] = []

    counter.subscribe(value => values.push(value))
    State.batch(() => {
      counter.dispatch({ type: "increment" })
      counter.dispatch({ type: "increment" })
    })

    expect(values).toEqual([2])
  })

  it("creates a derived state with select", () => {
    const counter = createCounter()
    const doubled = counter.select(value => value * 2)
    const values: number[] = []

    doubled.subscribe(value => values.push(value))
    counter.dispatch({ type: "increment" })

    expect(doubled.get()).toBe(2)
    expect(values).toEqual([2])
  })

  it("supports Symbol.subscribe", () => {
    const counter = createCounter()
    const values: number[] = []

    counter[Symbol.subscribe](value => values.push(value))
    counter.dispatch({ type: "increment" })

    expect(values).toEqual([1])
  })

  it("does not expose a direct setter", () => {
    const counter = createCounter()
    expect("set" in counter).toBe(false)
  })

  it("exposes a read-only accessor", () => {
    const counter = createCounter()
    const readonly = counter.readonly
    const values: number[] = []

    readonly.subscribe(value => values.push(value))
    counter.dispatch({ type: "increment" })

    expect(readonly.get()).toBe(1)
    expect(values).toEqual([1])
  })

  it("leaves the state untouched when the reducer throws", () => {
    const reducer = new StateReducer<number, void>(() => { throw new Error("boom") }, 3)

    expect(() => reducer.dispatch()).toThrow("boom")
    expect(reducer.get()).toBe(3)
  })
})

describe("StateReducer.fromHandlers", () => {
  type CounterAction =
    | { type: "increment" }
    | { type: "add", amount: number }

  function createTypeCounter() {
    return StateReducer.fromHandlers<number, CounterAction>(0, {
      increment: state => state + 1,
      add: (state, action) => state + action.amount
    })
  }

  it("routes actions by their type field", () => {
    const counter = createTypeCounter()

    expect(counter.dispatch({ type: "increment" })).toBe(1)
    expect(counter.dispatch({ type: "add", amount: 5 })).toBe(6)
  })

  it("ignores unknown action types", () => {
    const counter = createTypeCounter()
    const values: number[] = []
    counter.subscribe(value => values.push(value))

    // @ts-expect-error Unknown action is not part of the action union.
    counter.dispatch({ type: "unknown" })

    expect(counter.get()).toBe(0)
    expect(values).toEqual([])
  })
})

describe("StateReducer.fromProduce", () => {
  type TodoAction = { type: "add", title: string } | { type: "clear" }

  function createTodos(initial: string[] = []) {
    return StateReducer.fromProduce<string[], TodoAction>(initial, (draft, action) => {
      if (action.type === "add") draft.push(action.title)
      else draft.length = 0
    })
  }

  it("mutates a draft and stores the result", () => {
    const todos = createTodos()

    todos.dispatch({ type: "add", title: "write tests" })
    todos.dispatch({ type: "add", title: "ship it" })

    expect(todos.get()).toEqual(["write tests", "ship it"])
  })

  it("does not change the previous state", () => {
    const initial = ["one"]
    const todos = createTodos(initial)
    const values: string[][] = []

    todos.subscribe(value => values.push(value))
    todos.dispatch({ type: "add", title: "two" })

    expect(initial).toEqual(["one"])
    expect(values).toEqual([["one", "two"]])
  })

  it("accepts a returned state", () => {
    const counter = StateReducer.fromProduce<number, { type: "increment" }>(0, (draft, action) => {
      if (action.type === "increment") return draft + 1
    })

    expect(counter.dispatch({ type: "increment" })).toBe(1)
  })

  it("uses the equality option", () => {
    const todos = StateReducer.fromProduce<string[], TodoAction>(["one"], (draft, action) => {
      if (action.type === "add") draft.push(action.title)
    }, { equals: () => true })
    const values: string[][] = []

    todos.subscribe(value => values.push(value))
    todos.dispatch({ type: "add", title: "two" })

    expect(values).toEqual([])
  })
})
