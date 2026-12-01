# Reactive

All-around state engine with signals and fine-grained updates.

One small package for every kind of state. A signal stores a value. A derived value follows it. A record gives state a shape. A reducer gives every change an action. All of them share one subscription model, so learning one teaches you the rest.

Framework agnostic, typed end to end, and small enough to use for a single field.

Under the hood it supports two kinds of `Signal` ([`EventSignal`](https://github.com/FrameMuse/event-signal) and [`ClosureSignal`](https://github.com/FrameMuse/closure-signal)), and utils that make reactivity easier rather than piping. The state-management layer is described in [State Management](#state-management).

<p align="center">
  <a href="https://www.npmjs.com/package/@denshya/reactive">
    <img src="https://img.shields.io/npm/v/@denshya/reactive?color=007ec6" />
    <img alt="npm package minimized gzipped size" src="https://img.shields.io/bundlejs/size/@denshya/reactive">
  </a>
  <a href="http://commitizen.github.io/cz-cli/"><img src="https://img.shields.io/badge/commitizen-friendly-brightgreen.svg" alt="Commitizen friendly" /></a>
</p>

## Getting Started with `State`

### Quick Peek

```ts
import { State, StateArray, Notifier } from "@denshya/reactive"

const blog = {
  articles: new StateArray([{
    title: "",
    description: ""
  }]),
  user: new State({
    id: 1,
    name: "FrameMuse"
  }),
  admin: {
    enabled: new State(false),
    save: new Notifier,
    cancel: new Notifier,
  }
}

blog.articles.push({
  title: "How to use `Reactive`",
  description: "Follow our guides..."
})

blog.admin.enabled.set(true) // Active admin UI.

blog.admin.save.subscribe(() => fetch("/blog", { method: "POST", body: JSON.stringify(blog) }))
blog.admin.save.dispatch() // e.g. Button triggers saving.

blog.user.set({ id: 2, name: "Denshya" }) // Replace user.
blog.user.$.name.set("Reactive") // Partial change.
```

> [!Note]
> Updating a state doesn't cause updates to other ones.

> [!Tip]
> It's similar but more powerful than <https://tanstack.com/store/latest/docs/overview>

### `State` comprehends two types of `Signal`

Using event-based signals

```ts
import { State } from "@denshya/reactive"

const balance = new State(0)
const income = new State(100)
const debt = new State(500)

const salary = income.to(it => it / 2)
salary.subscribe(salary => balance.set(it => it + salary))

const netWorth = balance.to(balance => balance - debt)
```

Using closure-based ones

```ts
import { State } from "@denshya/reactive"

const balance = new State(0)
const income = new State(100)
const debt = new State(500)

const salary = State.capture(() => income.use() / 2)
State.capture(() => {
  balance.set(balance.get() + salary.use())
})

const netWorth = State.capture(() => balance.use() - debt.use())
```

`State` modes are **interchangeable**, so you can use both together.

## Transforms

### `state.to`

`to` method is `map` function under a different name because `state.map(x => x.map(e => e))` seems a bit weird.
And it looks neat as Tacit programming - `string.to(Number)`

It creates a new `State` instance, transforms the value and assign it to the new instance.

It is useful when you want to select a value, but save reactivity:

```ts
import { State } from "@denshya/reactive"

const ypx = new State("15px")
const y = ypx.to(parseFloat)

ypx.set("16px") // Will set `y` to `16`.
y.set(15) // Will not affect `ypx`.
```

Keep the mapping function on plain values. `to` is the boundary that connects a pure helper to the state graph.

### `state.from`

It exposes `set` method that hooks to places where Signal-like structures required

It is useful when you want to fit "source" (or "sink") from where a new value is coming to a desired one:

```ts
import { State } from "@denshya/reactive"

const pointerX = new State(0)

window.addEventListener("pointermove", pointerX.from(event => event.x))
window.when("pointermove").subscribe(pointerX.from(event => event.x))

const event = new State(new PointerEvent(""))
event.sets(pointerX.from(event => event.x))
```

This literally says "`event` sets `value` from `event.currentTarget.value`".

## Batching

`State.batch` groups multiple writes so subscribers are notified once with the final values.

```ts
import { State } from "@denshya/reactive"

const first = new State("John")
const last = new State("Doe")
const full = State.combine([first, last], (first, last) => `${first} ${last}`)

full.subscribe(console.log) // Logs once with "Jane Roe".

State.batch(() => {
  first.set("Jane")
  last.set("Roe")
})
```

`State.combine` still runs its reducer once per changed source. The batch coalesces notifications, not the reducer calls. Use `State.capture` when the derivation itself should run once per batch:

```ts
const full = State.capture(() => `${first.use()} ${last.use()}`)
```

By default the batch flushes before `State.batch` returns. Pass a scheduler to defer the flush:

```ts
await State.batch(() => {
  first.set("Janet")
  last.set("Doe")
}, queueMicrotask)

await State.batch(() => {
  first.set("Jan")
}, requestAnimationFrame)
```

A scheduler receives the flush callback and may run it immediately, in a microtask, or before the next frame. Without a scheduler, `State.batch` returns the closure's value after the synchronous flush. With a scheduler, it returns a promise that resolves after the flush with the same value. Nested batches join the outer transaction.

Batching applies to `StateArray` and `StateMap` changes as well. `Emitter` and `StateFSM.when` stay event-per-dispatch.

## Access properties

```ts
import { State } from "@denshya/reactive"

const app = new State({ user: { name: "test" } })
// Regular Access
app.get().user.name
app.current.user.name
// Observable Access
app.$.user.$.name.subscribe(console.log) // Logs `app.user.name` changes.
// Usage of `$` is cached and an observable for accessed property only created when first accessed.
app.$.user === app.$.user // true
```

## `State` Static methods

```ts
import { State } from "@denshya/reactive"

/** Captures every `use()` that appear in the closure and subscribes to their updates produces new value. */
State.capture(() => state1.use() + state2.use())
/** Combines several state-like values into one with a strategy. */
State.combine([state1, state2], (state1, state2) => state1 + state2)
/** Finds all (shallow) values in `Record` or `Array` and outputs it `State` with unwrapped values. */
State.collect([state1, state2]) // Reduces to e.g. `State<[number, number]>` from `[State<number>, State<number>]`
State.collect({ foo: state1, bar: state2 }) // Reduces to `State<{ foo: number, bar: number }>`

/** Builds a string state from string template of observables. */
State.f`display: ${style.$.display}; opacity: ${1}`
/** Creates `State` from a plain value or forks from existing one. */
State.from(...)
/** Groups writes and notifies each changed state once with its final value. */
State.batch(() => { ... })
/** Unwraps any Signal-like structure. */
State.get(...)
/** Uses any Signal-like structure (even third-party) as `ClosureSignal` - can be used in `State.capture`. */
State.use(signalLike)
/** Subscribes to any Signal-like structure. */
State.subscribe(signalLike, () => {...})
/** Subscribes to any Signal-like structure and invokes `callback` immediately once. */
State.subscribeImmediate(signalLike, () => {...})
```

## `StateArray`

An array representation of `State`, it has more convenient `at` and `push` methods, and new one `delete`.

```ts
import { State, StateArray } from "@denshya/reactive"

const array = new StateArray([1,2,3])
array.subscribe(console.log) // Logs `array` changes.

array.set([1,2,3,4])
array.push(5) // Triggers update.
array.at(2) // Returns an observable that reflects the value at desired index.

// Index can also be observable.
const index = new State(1)
array.at(index)

array.delete(2) // Triggers update.
console.log(array.get()) // [1,2,4,5]
```

However, you can still use `State` with arrays by using `$[index]`, it will still work but not so comfortable.

## `StateMap`

A `Map` that notifies subscribers after every mutation. It implements `subscribe` and `subscribeImmediate`, so `State.batch` applies to it too.

```ts
import { State, StateMap } from "@denshya/reactive"

const users = new StateMap<string, { name: string }>([["1", { name: "FrameMuse" }]])
users.subscribe(console.log) // Logs `users` changes.

users.set("2", { name: "Denshya" })
users.set({ "3": { name: "Reactive" } }) // Assigns multiple entries.
users.delete("1")

// A key can be observable. The state follows key and map changes.
const selectedId = new State("2")
const selected = users.get$(selectedId) // State of the selected user.

users.clear() // `selected` becomes `undefined`.
```

Create maps from plain data:

```ts
const fromRecord = StateMap.fromJSON({ a: 1, b: 2 })
const list = new State([{ id: 1, name: "FrameMuse" }])
const fromUsers = StateMap.fromIterable(list) // Uses `item.id` as the key.
```

Batching also works with maps:

```ts
State.batch(() => {
  users.set("1", { name: "FrameMuse" })
  selectedId.set("1")
})
```

## `StateFSM`

Finite State Machine, based on `Signal` and `Emitter`.

```ts
const character = {
  state: new StateFSM<"idle" | "walking" | "running">("idle")
}

state.when("idle").subscribe(() => {...})
state.when("walking").subscribe(() => {...})
state.subscribe(state => state === "idle" && idle())
state.set("walking")
```

## Third-part Sourcing

If reactive source is third-party, you can use `.from` method that is present on many class constructors
like `State`, `StateArray`, etc. to convert the third-party to canonical.

Something like `StateArray.from(state)` can be used to copy values too.

```ts
const someState = new State([1,2,3])
const stateArray = StateArray.from(someState) // => [1,2,3]
```

```ts
import { State } from "@denshya/reactive"

const state = State.from({
  #value: 1,
  subscribe(next: (value: number) => void) {
    const id = setInterval(() => next(this.#value + 1), 1000)
    return () => clearInterval(id)
  }
})
state // => `State` instance.
```

## Serialization

`State` (and other) has hidden `toJSON` method, which outputs actual value for serialization.

```ts
import { State, StateArray, StateMap } from "@denshya/reactive"

const bool = new State(true)
const string = new State("text")
const record = new State({foo:"bar"})
const array = new StateArray([1,2,3])
const map = new StateMap([["key", "value"]])

JSON.stringify({ bool, string, record, array, map })
```

=>

```json
{
  "bool": true,
  "string": "text",
  "record": { "foo" : "bar" },
  "array": [1, 2, 3],
  "map": { "key": "value" }
}
```

## Unsubscribing

All subscriptions follow [WICG Observable API proposal](https://github.com/WICG/observable) and thus return object (record) with callback to unsubscribe.

```ts
const state = new State(123)
const subscription = state.subscribe(() => {...})

subscription.unsubscribe()
```

However, this library handles multiple variations of subscriptions/unsubscribe if it's reasonable.
e.g. `State.subscribe(signalLike, () => {...})` will return `subscription` just like in the example above,
even if `signalLike.subscribe` returns different one.

## State Management

`State` is the core primitive. It holds a value and tells subscribers when the value changes. Every state primitive here is built on it.

The state layer answers a question the primitives leave open: who may change a value, and why. `StateReducer` makes every change an action. `StateRecord` makes state a class with named fields and actions. Both stay signal-based. `subscribe`, `to`, `State.batch` and `State.capture` work on them unchanged.

The shift is deliberate. A signal describes how a value flows. A state container describes how a value may change. A raw `State` has a public `set`, so any code can write it. A reducer or a record puts that power behind an action. Changes become traceable, and the shape of the state becomes explicit.

> [!Note]
> `State` remains the right primitive for small, local values. Reach for the state layer when a value has rules, several writers, or a shape worth naming.

### `StateReducer`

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

`dispatch` returns the next state. State subscribers hear about a change only when the new state differs from the old one. Action listeners hear about every dispatch, including a dispatch that left the state equal. This keeps an action log complete while the view stays quiet.

```ts
counter.onAction(action => console.log(action)) // Every action.
counter.subscribe(state => console.log(state)) // Only real changes.
```

Use `to` to derive a value and `readonly` to hand a consumer a view without `dispatch`. Pass `equals` to define a custom notion of equality:

```ts
const shape = new StateReducer(
  (state, action: { x: number, y: number }) => action,
  { x: 0, y: 0 },
  { equals: (previous, next) => previous.x === next.x && previous.y === next.y }
)
```

Batching applies here too. Several dispatches inside `State.batch` notify once with the final state.

#### Handler maps

Most reducers are a switch over `action.type`. `StateReducer.fromHandlers` turns that switch into a map:

```ts
type CounterAction = { type: "increment" } | { type: "add", amount: number }

const counter = StateReducer.fromHandlers<CounterAction, number>(0, {
  increment: state => state + 1,
  add: (state, action) => state + action.amount
})
```

Each key is an `action.type` string. The matching handler receives the narrowed action. An unknown type returns the current state and notifies nobody.

#### Mutation style

Not every reducer reads well as a pure return. `StateReducer.fromProduce` passes a draft to a producer, and the producer may write to it:

```ts
type TodoAction = { type: "add", title: string } | { type: "clear" }

const todos = StateReducer.fromProduce<TodoAction, string[]>([], (draft, action) => {
  if (action.type === "add") draft.push(action.title)
  else draft.length = 0
})

todos.dispatch({ type: "add", title: "Write docs" })
todos.get() // ["Write docs"]
```

The producer can also return the next state. `undefined` keeps the draft. The draft is a shallow copy, so top-level writes do not touch the previous state. The draft shares nested objects and arrays with the previous state. Replace them instead of changing them in place, or return a new state.

### `StateRecord`

A class whose fields carry state and whose methods carry actions. The class itself defines the shape. No separate schema, no `valueOf` hook.

```ts
import { StateRecord } from "@denshya/reactive"

const { local, action } = StateRecord

class Counter extends StateRecord {
  @local accessor count = 0
  @local accessor label: string = "counter"

  @action increment() {
    this.count++
    this.label = "incremented"
    return this.count
  }
}

const counter = new Counter()
counter.increment()
counter.get() // { count: 1, label: "incremented" }
```

The decorator names are generic, so destructuring them keeps decorator lines short. `local` and `action` are the same functions as `StateRecord.local` and `StateRecord.action`.

`StateRecord.local` registers a field. Reads return plain values. Writes notify the record and the field. Registered fields appear in `get()`, `toJSON` and `set()`.

`StateRecord.action` runs the method body in one `State.batch` and then reports the call to `onAction`. Several field writes inside a method notify once.

```ts
counter.subscribe(state => console.log(state)) // The whole record, minus methods.
counter.$.count.subscribe(count => console.log(count)) // One field.
counter.onAction(action => console.log(action)) // { name: "increment", args: [] }
```

`set` accepts a partial snapshot or a function from the current snapshot:

```ts
counter.set({ count: 10 })
counter.set(state => ({ count: state.count + 1 }))
```

`$` gives per-field observables. A write through `$` goes back into the record, so there is one source of truth. `readonly` gives a view without `set` or actions.

`use` reads the whole record inside `State.capture` and tracks every field. `to` derives a value from the snapshot:

```ts
const doubled = counter.to(state => state.count * 2)
const alsoDoubled = State.capture(() => counter.use().count * 2)
```

```ts
counter.$.count.set(4)
counter.$.count.set(current => current + 1)
```

Serialization follows the same shape:

```ts
JSON.stringify(counter) // { "count": 4, "label": "incremented" }
const restored = Counter.fromJSON({ count: 7 })
```

`fromJSON` calls `new this()`, then applies the data. A record with required constructor arguments needs another path.

#### Decorators

`local` and `action` follow the standard decorator proposal, which needs `experimentalDecorators: false` and `useDefineForClassFields: true`.

`@local accessor count = 0` is the efficient form. The accessor lives on the prototype, so the record does not define one per instance. `@local count = 0` also works. It installs an own accessor after field initialization.

Both decorators still accept the legacy `(prototype, key, descriptor)` signature:

```ts
local(Counter.prototype, "count")
Object.defineProperty(
  Counter.prototype,
  "increment",
  action(Counter.prototype, "increment", Object.getOwnPropertyDescriptor(Counter.prototype, "increment")!)
)
```

Prefer the standard form for new code.

## Other Primitives

### `Messager`

Dispatcher for single messages. Useful for building custom `Signal`-like structures.

### `Notifier`

Is a `Messager` but only for empty messages. Use for semantics.

### `Batcher`

The transaction runner behind `State.batch`. It exposes the same `batch` method as a static.

```ts
import { Batcher } from "@denshya/reactive"

Batcher.batch(() => {
  first.set("Jane")
  last.set("Roe")
})
```

### `Emitter`

A key-based event messager, usually known as Event Emitter.

```ts
import { Emitter } from "@denshya/reactive"

interface Events {
  add: number
}

const emitter = new Emitter<Events>
emitter.when("add").subscribe(console.log) // Logs `add` events.
emitter.dispatch("add", 1)
```
