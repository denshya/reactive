---
sidebar_position: 1
---

# Getting Started

## Install

```bash
bun add @denshya/reactive
```

Or with npm:

```bash
npm install @denshya/reactive
```

The package is ESM only. It has no runtime dependencies.

## Mental Model

Every primitive in the library is a source you can read, observe and write.

- Read a value with `get()` or `.current`.
- Write a value with `set()` or a container method.
- Observe a value with `subscribe()`.
- Derive a value with `to()`, `State.combine` or `State.capture`.

## First State

```ts
import { State } from "@denshya/reactive"

const count = new State(0)

const unsubscribe = count.subscribe(value => {
  console.log(value)
})

count.set(1) // Logs 1.
count.set(current => current + 1) // Logs 2.

unsubscribe.unsubscribe()
```

## Derived Value

```ts
const price = new State(100)
const tax = new State(0.2)

const total = State.capture(() => price.use() * (1 + tax.use()))

total.get() // 120
price.set(200)
total.get() // 240
```

## Action-Driven State

When a value has rules or several writers, put changes behind an action.

```ts
import { StateReducer } from "@denshya/reactive"

type Action = { type: "increment" } | { type: "reset" }

const counter = new StateReducer<Action, number>((state, action) => {
  return action.type === "increment" ? state + 1 : 0
}, 0)

counter.dispatch({ type: "increment" })
counter.get() // 1
```

Read [State Reducer](./state-management/reducer.md) and [State Record](./state-management/record.md) for the full state layer.

## TypeScript Setup

The library works with default TypeScript settings. `StateRecord` decorators need two flags when you use the standard decorator form:

```json title="tsconfig.json"
{
  "compilerOptions": {
    "experimentalDecorators": false,
    "useDefineForClassFields": true
  }
}
```

Legacy decorators also work. See [State Record](./state-management/record.md#decorators).

## Next Steps

- [State](./core/state.md) covers reads, writes, selectors and static helpers.
- [Collections](./core/collections.md) covers arrays, maps and finite state machines.
- [Batching](./guides/batching.md) covers transactions and lazy derivations.
- [Framework Recipes](./guides/frameworks.md) shows how to connect a framework.
