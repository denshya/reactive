---
sidebar_position: 1
---

# State

`State` is the core primitive. It holds a value and tells subscribers when the value changes. Every other container in the library builds on it.

```ts
import { State } from "@denshya/reactive"

const count = new State(0)
```

## Read

```ts
count.get() // 0
count.current // 0
```

`get()` and `.current` are equivalent. Both return the current value without notifying anyone.

`use()` also reads the value, but it records the read when called inside `State.capture`:

```ts
const derived = State.capture(() => count.use() * 2)
```

Use `use()` when you are building a derivation. Use `get()` everywhere else.

## Write

```ts
count.set(1)
count.set(current => current + 1)
```

`set` accepts a value or an updater function. It notifies subscribers after the value changes.

`copy` reads another source once and sets its value. It accepts anything with `get()` or a `{ current }` ref. It does not stay linked.

```ts
const draft = new State("")
draft.copy(savedTitle) // One-time read of `savedTitle`.
```

`sets` is the linked version in the other direction. It pushes every later update of this state into another one, and returns an `Unsubscribe`:

```ts
const link = title.sets(draft) // `draft` follows `title` from now on.
link.unsubscribe()
```

`State` does not compare values. Two writes of the same value notify twice. Use `StateReducer` with an `equals` option when you need change detection, or guard the write yourself.

## Subscribe

```ts
const subscription = count.subscribe(value => {
  console.log(value)
})

subscription.unsubscribe()
```

All subscriptions return an object with `unsubscribe()`. This follows the Observable API proposal, so it stays uniform even when the source is third party.

Subscribe immediately, with one call for the current value:

```ts
const subscription = count.subscribeImmediate(value => {
  console.log(value) // Runs now, then on every change.
})
```

Bind a subscription to an `AbortSignal`:

```ts
const controller = new AbortController()
count.subscribe(console.log, { signal: controller.signal })

controller.abort()
```

Wait for the next value:

```ts
const next = await count.upcoming
```

## Selectors

`$` gives observable access to properties of the value.

```ts
const app = new State({ user: { name: "test" } })

app.$.user.$.name.subscribe(console.log)
app.$.user.$.name.set("me")

app.get().user.name // "me"
```

Each accessed property returns a `State`. Access is cached, so `app.$.user === app.$.user` is `true`, and a nested state is created only on first access.

Methods on the value are wrapped too. A method that returns the same object is treated as a mutation and triggers an update:

```ts
const list = new State([3, 1, 2])

list.$.sort() // Array.sort returns the same array.
list.get() // [1, 2, 3]
```

Methods that return a different value produce a derived state instead. In that case the call itself does not notify, because the underlying value was not replaced.

> [!NOTE]
> `$` is a convenience layer. It derives one state per property from the root state, so a nested write still updates the root. For hot paths, a dedicated `State`, `StateArray` or `StateMap` is cheaper.

## Derive

`to` transforms a value and keeps the result reactive:

```ts
const ypx = new State("15px")
const y = ypx.to(parseFloat)

ypx.set("16px") // `y` becomes 16.
y.set(15) // Does not affect `ypx`.
```

Keep the mapping function on plain values. `to` is the boundary that connects it to the state graph; see [State at the boundary](#state-at-the-boundary).

The mapping function runs when the source changes. In `0.12` and later, a fork attaches to its source only while someone observes it, and reads from the source on demand when detached. See [Batching and Derivations](./../guides/batching.md#lazy-derivations).

`is` compares the value and returns an observable boolean:

```ts
const status = new State("idle")

const isIdle = status.is("idle")
const isSame = status.is(otherStatus)
const isLong = status.is(value => value.length > 4)
```

`remap` maps the value through a table of cases. Values with an own entry are replaced. Everything else passes through unchanged. Add `default` to replace the pass-through fallback:

```ts
const theme = new State<"light" | "dark">("dark")
const icon = theme.remap({ dark: "lu-sun", default: "lu-moon" })

theme.set("light")
icon.get() // "lu-moon"
```

Case values can be plain values, other states or getter functions:

```ts
const preference = new State<"system" | "light">("system")
const systemTheme = new State<"light" | "dark">("dark")

const resolved = preference.remap({ system: systemTheme, default: "light" })
```

`remap` keys are property-key values. Boolean and object states only use `default` or pass through. A literal `"default"` value uses the `default` entry for both its own case and the fallback.

## State at the boundary

`State` is a dependency, not a primitive value. It is not an effect wrapper either. It has its own lifecycle, subscriptions and ownership rules, so it belongs at the boundary of a feature, not inside every value helper.

A helper that transforms a value takes the value, not a `State`. The state API is what connects the helper to the graph:

```ts
// Plain helper. No State import.
const formatTemperature = (value: string) => value.trim() || "?"

const celsius = new State("0")

// `to` is the boundary.
const label = celsius.to(formatTemperature)
const summary = State.f`${celsius.to(formatTemperature)} °C`
```

Do not move the state into the helper:

```ts
// Avoid: the helper now depends on the reactive package and hides a subscription.
const formatTemperature = (state: State<string>) =>
  state.to(value => value.trim() || "?")
```

The second version is a derivation, not a value helper. It cannot be tested or reused without the reactive package, and the place where reactivity enters is no longer visible.

Rules of thumb:

1. A helper that transforms one value takes `T` and returns `U`.
2. A helper that transforms several values takes plain values and is lifted with `State.combine` or `State.f`.
3. A helper that writes takes a `writeonly` view or a callback, not the whole `State`.
4. Keep `State` imports out of pure modules.

`StateOrPlain<T>` is for component props that accept either a value or a source. It is not a reason to make every helper state-aware.

## Views

`readonly` exposes a read and subscribe pair without `set`:

```ts
const view = count.readonly
view.get()
view.subscribe(console.log)
// view.set is not available.
```

`writeonly` exposes only `set`:

```ts
const sink = count.writeonly
sink.set(5)
```

Both are cheap objects, suitable for handing a narrow API to a consumer.

## Source Adapter

`from` turns a callback into a setter for this state:

```ts
const pointerX = new State(0)

window.addEventListener("pointermove", pointerX.from(event => event.x))
```

The returned function has aliases `set` and `next`, so it fits any API that expects one of them.

## Static Helpers

### `State.capture`

Runs a closure and tracks every `use()` call inside it:

```ts
const total = State.capture(() => price.use() * quantity.use())
```

The result updates when any captured source changes. A `get()` call inside the closure is not tracked.

Only `use()` calls are captured. Plain reads and writes inside the closure still work, but they do not become dependencies.

### `State.combine`

Combines several sources with a function:

```ts
const full = State.combine([first, last], (first, last) => `${first} ${last}`)
```

The reducer runs once per changed source. Use `State.capture` when the derivation should run once per batch instead.

### `State.collect`

Unwraps a record or array of sources into one state:

```ts
const pair = State.collect([state1, state2]) // State<[number, number]>
const user = State.collect({ name: nameState, age: ageState })
```

### `State.f`

Builds a string from a template of sources:

```ts
const style = new State({ display: "block", opacity: 1 })

const css = State.f`display: ${style.$.display}; opacity: ${style.$.opacity}`
```

### `State.from`

Creates a state from a plain value or a signal-like source:

```ts
State.from(1) // State<number> with the value 1.
State.from(existingState) // A copy of the current value.
State.from(observableLike) // Subscribes to future updates.
```

### `State.get` and `State.use`

Unwrap any reactive source:

```ts
State.get(maybeSignal) // Current value, or the value itself.
State.use(thirdPartyObservable) // Read inside a capture.
```

`State.get` and `State.use` accept states, signals, observable-like objects, getters and plain values.

### `State.subscribe` and `State.subscribeImmediate`

Subscribe to any source, not only `State`:

```ts
State.subscribe(source, console.log)
State.subscribeImmediate(source, console.log)
```

### `State.batch`

Group writes into one transaction:

```ts
State.batch(() => {
  first.set("Jane")
  last.set("Roe")
})
```

Read [Batching](./../guides/batching.md) for schedulers and nesting.

### `State.asyncIterableOf`

Turn a state of promises into an async iterable:

```ts
for await (const value of State.asyncIterableOf(promiseState)) {
  console.log(value)
}
```

## Serialization

`State` implements `toJSON`, so it serializes as its current value:

```ts
JSON.stringify(new State({ foo: "bar" })) // {"foo":"bar"}
```

See [Serialization](./../guides/serialization.md) for containers and records.
