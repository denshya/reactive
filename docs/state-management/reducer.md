---
sidebar_position: 1
---

# State Reducer

An action-driven state. It owns one value and changes it only by folding an action through `reduce`. There is no public `set`.

```ts
import { StateReducer } from "@denshya/reactive"

type CounterAction = { type: "increment" } | { type: "add", amount: number }

const counter = new StateReducer<CounterAction, number>((state, action) => {
  if (action.type === "increment") return state + 1
  return state + action.amount
}, 0)

counter.dispatch({ type: "increment" }) // 1
counter.dispatch({ type: "add", amount: 5 }) // 6
counter.get() // 6
```

The action type comes first. The state type is optional. Omit both type arguments to let TypeScript infer the state from the reducer and the initial value:

```ts
const counter = new StateReducer((state: number, action: CounterAction) => {
  if (action.type === "increment") return state + 1
  return state + action.amount
}, 0)
```

When you pass only the action type, the state type defaults to `unknown`, so pass both type arguments to get a usable state type.

## Why a reducer

`State` is a value you assign. `StateReducer` is a value you transition. Every change has an action behind it, so the change is traceable and the allowed transitions are explicit.

> [!NOTE]
> `State` remains the right primitive for small, local values. Reach for a reducer when a value has rules, several writers, or a history worth logging.

## Dispatch

`dispatch` applies an action and returns the next state.

```ts
const next = counter.dispatch({ type: "add", amount: 10 })
```

Inside `State.batch`, several dispatches notify once with the final state.

## Two notification paths

State subscribers and action listeners follow different rules:

```ts
counter.subscribe(state => console.log(state)) // Only real changes.
counter.onAction(action => console.log(action)) // Every dispatch.
```

- `subscribe` fires only when `equals` says the state changed. The default is `Object.is`.
- `onAction` fires on every dispatch, including a dispatch that produced an equal state. It runs after the state update.

This keeps an action log complete while the view stays quiet.

## Equality

Pass `equals` to define a custom notion of equality:

```ts
const shape = new StateReducer(
  (state, action: { x: number, y: number }) => action,
  { x: 0, y: 0 },
  { equals: (previous, next) => previous.x === next.x && previous.y === next.y }
)
```

Equal transitions still reach `onAction` listeners.

## `to` and readonly

```ts
const doubled = counter.to(value => value * 2)
const publicView = counter.readonly
```

`to` derives a value with the same lazy rules as `State.to`. `readonly` gives a consumer `get` and `subscribe` without `dispatch`.

## Handler maps

Most reducers are a switch over `action.type`. `fromHandlers` turns that switch into a map:

```ts
type CounterAction = { type: "increment" } | { type: "add", amount: number }

const counter = StateReducer.fromHandlers<CounterAction, number>(0, {
  increment: state => state + 1,
  add: (state, action) => state + action.amount
})
```

Each key is an `action.type` string. The matching handler receives the narrowed action. An unknown type returns the current state and notifies nobody.

## Mutation style

Not every reducer reads well as a pure return. `fromProduce` passes a draft to a producer:

```ts
type TodoAction = { type: "add", title: string } | { type: "clear" }

const todos = StateReducer.fromProduce<TodoAction, string[]>([], (draft, action) => {
  if (action.type === "add") draft.push(action.title)
  else draft.length = 0
})

todos.dispatch({ type: "add", title: "Write docs" })
todos.get() // ["Write docs"]
```

The producer may also return the next state. `undefined` keeps the draft.

The draft is a shallow copy of a plain object, array, map or set. Top-level writes do not touch the previous state. Nested objects and arrays are shared, so replace them or return a new state instead of changing them in place.

## Serialization

`toJSON` returns the current state:

```ts
JSON.stringify(counter) // 6
```

## API

```ts
type StateReducerFunction<A, S> = (state: S, action: A) => S

interface StateReducerOptions<S> {
  equals?: (previous: S, next: S) => boolean
}

class StateReducer<A = void, S = unknown> {
  dispatch(action: A): S
  get(): S
  get current(): S
  to<U>(predicate: (state: S) => U): State<U>
  subscribe(listener: (value: S) => void, options?: ObservableOptions): Unsubscribe
  onAction(listener: (action: A) => void, options?: ObservableOptions): Unsubscribe
  get readonly(): AccessorGet<S> & Subscriptable<S>
  toJSON(): S
}
```
