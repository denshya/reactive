---
sidebar_position: 1
---

# Batching and Derivations

## Batching

`State.batch` groups writes into one transaction. Each changed state notifies once with its final value.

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

Nested batches join the outer transaction.

```ts
State.batch(() => {
  first.set("Jane")

  State.batch(() => {
    last.set("Roe")
  })
})
// One notification.
```

### Schedulers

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

A scheduler receives the flush callback and may run it immediately, in a microtask, or before the next frame. Without a scheduler, `State.batch` returns the closure's value after a synchronous flush. With a scheduler, it returns a promise that resolves after the flush with the same value.

A synchronous batch flushes any pending scheduled transaction first, so an older deferred batch cannot swallow a newer synchronous one.

### What coalesces

| Primitive | Behavior inside a batch |
| --- | --- |
| `State` and subclasses | One notification per changed state |
| `StateArray` | One notification with the final array |
| `StateMap` | One notification with the final map |
| `StateRecord` | One notification with the final snapshot |
| `StateReducer` | One notification with the final state |
| `ClosureSignal.Computed` | One recomputation per batch |
| `Emitter` | One dispatch per call |
| `StateFSM.when` | One event per `set` |

## `combine` versus `capture`

`State.combine` runs its reducer once per changed source:

```ts
const full = State.combine([first, last], (first, last) => `${first} ${last}`)

State.batch(() => {
  first.set("Jane")
  last.set("Roe")
})
// The reducer runs twice, subscribers hear once.
```

`State.capture` runs the closure once per batch:

```ts
const full = State.capture(() => `${first.use()} ${last.use()}`)

State.batch(() => {
  first.set("Jane")
  last.set("Roe")
})
// The closure runs once.
```

Use `capture` when the derivation is expensive or has side effects.

## Lazy derivations

`State.to`, `StateArray.to` and `StateArray.map` are lazy. A derived value attaches to its source only while someone observes it.

```ts
const source = new State(1)
const double = source.to(value => value * 2)

double.get() // 2, computed now
source.set(3)
double.get() // 6, computed from the source on read
```

Behavior to know about:

- With no observers, the mapping function does not run on every source change. It runs when the derived value is read.
- A manual `fork.set()` value persists while the source is unchanged. The next source change makes the fork stale, and the following read pulls the derived value from the source.
- `subscribeImmediate` reads through `get()`, so it sees the fresh derived value.
- The fork detaches when its last subscriber leaves. A removed view does not keep its source alive.

> [!TIP]
> If a mapping function has a side effect you depend on, call `get()` or keep a subscription. A pure mapping function does not need either.

## Reading a derived value safely

`get()` and `.current` refresh a stale derivation before returning. Both are safe to call on a detached fork:

```ts
const label = source.to(value => `Value: ${value}`)

source.set(10)
label.get() // "Value: 10"
```

This is the recommended way to sample a derived value outside a subscription.
