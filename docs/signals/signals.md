---
sidebar_position: 1
---

# Signals

The library supports two styles of signals. They are interchangeable, so one app can use both.

- `Signal` is the base class. `EventSignal` and `State` extend it.
- `StateArray`, `StateBoolean`, `StateReducer` and `StateRecord` extend `State`.
- `StateFSM` extends `EventSignal`.
- `ClosureSignal.Computed` produces values with closure tracking, and can feed a `State`.

## Event-based signals

An event-based signal holds a value and pushes it to subscribers. `State`, `StateArray`, `StateMap`, `StateBoolean`, `StateReducer`, `StateRecord` and `EventSignal` all work this way.

```ts
import { State } from "@denshya/reactive"

const balance = new State(0)
const income = new State(100)
const debt = new State(500)

const salary = income.to(value => value / 2)
salary.subscribe(value => balance.set(current => current + value))

const netWorth = State.combine([balance, debt], (balance, debt) => balance - debt)
```

Reads and writes are explicit. Subscribers hear about a change when the value changes.

## Closure-based signals

A closure-based signal records which values a closure reads. When one of them changes, the closure runs again.

```ts
import { State } from "@denshya/reactive"

const balance = new State(0)
const income = new State(100)
const debt = new State(500)

const salary = State.capture(() => income.use() / 2)

const netWorth = State.capture(() => balance.use() - debt.use())
```

`State.capture` is the usual entry point. It returns a `State`, so a captured value can be observed, derived and serialized like any other state.

Inside the closure, `use()` records a dependency. `get()` only reads. A `get()` call does not subscribe the closure to that source.

## `ClosureSignal`

The underlying primitives are available directly.

```ts
import { ClosureSignal } from "@denshya/reactive"

const first = new ClosureSignal.State(1)
const second = new ClosureSignal.State(2)

const sum = new ClosureSignal.Computed(() => first.get() + second.get())

sum.get() // 3
first.set(10)
sum.get() // 12
```

`ClosureSignal.State` is a source. `ClosureSignal.Computed` is a derived value. Both expose `get()` and `.current`.

`Computed` recomputes once per batch. Several source writes inside `State.batch` produce one recomputation.

```ts
State.batch(() => {
  first.set(20)
  second.set(30)
})
// `sum` recomputes once.
```

## `EventSignal`

A minimal signal with a value, a setter and subscribers. It is the base of `StateFSM`.

```ts
import { EventSignal } from "@denshya/reactive"

const signal = new EventSignal(0)

signal.subscribe(value => console.log(value))
signal.set(1)
signal.set(value => value + 1)
```

Unlike `State`, `EventSignal` has no `$`, no `to` and no static helpers. Use it when you need a small observable value and nothing else.

## Choosing a style

| Need | Use |
| --- | --- |
| A value that changes through explicit writes | `State` and friends |
| A value computed from several sources | `State.capture` or `ClosureSignal.Computed` |
| A minimal observable value | `EventSignal` |
| A class with fields and actions | `StateRecord` |
| A value that changes through actions | `StateReducer` |

## Subscription model

Every signal follows the same subscription contract:

```ts
const subscription = source.subscribe(value => { /* ... */ })
subscription.unsubscribe()
```

`State.subscribe(source, callback)` works with any of them, and with third-party observable-like objects.
