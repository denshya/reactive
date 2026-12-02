---
sidebar_position: 4
---

# Upgrading

## 0.12

### New state layer

`StateReducer` and `StateRecord` are new. Nothing existing changed for code that does not use them.

```ts
import { StateReducer, StateRecord } from "@denshya/reactive"

const { local, action } = StateRecord
```

See [State Reducer](./../state-management/reducer.md) and [State Record](./../state-management/record.md).

### Ownership and Lifespace

`State.ownership` is installed internally. Use `State.ownership.delegate(owner)` for setup blocks.

`State.lifespace` is new. It suspends and resumes every subscription created in a space.

What can break:

- Third-party observables do not join a Lifespace automatically. Use `space.hold` for them.

See [Subscriptions and ownership](./subscriptions.md).

### Lazy derivations

`State.to`, `StateArray.to` and `StateArray.map` now attach to their source only while observed. With no observers they compute on read.

What can break:

- Code that relied on a mapping function running on every source change without an active subscription. Call `get()` or keep a subscription.
- Code that expected a detached fork to keep the value set by a manual `fork.set()` forever. The value persists only while the source is unchanged.

What improves:

- Forks owned by removed views no longer stay subscribed to their source.
- Reading a detached fork returns the fresh derived value.

See [Batching and Derivations](./batching.md#lazy-derivations).

### Decorators

`StateRecord` uses standard decorators. Set:

```json title="tsconfig.json"
{
  "compilerOptions": {
    "experimentalDecorators": false,
    "useDefineForClassFields": true
  }
}
```

Legacy decorator signatures still work, so a project that keeps `experimentalDecorators: true` can use `StateRecord` without changing its config.

### `FlowModel` removed

`FlowModel` and `FlowModel.Collection` are removed. `StateRecord` replaces the class-based model with decorated fields and actions.

See [State Record](./../state-management/record.md).

### `subscribeImmediate` renamed

`subscribeImmediate` is now `subscribeAndRun` on `State`, `StateMap` and the static `State` helper. The old name still works but is deprecated.

```ts
state.subscribeAndRun(render)
State.subscribeAndRun(source, render)
```

## Version lines

| Line | Package | Notes |
| --- | --- | --- |
| `0.1` to `0.3` | `@denshya/flow` | `Flow` API |
| `0.4` and later | `@denshya/reactive` | `Flow` renamed to `State` |

Code written for `@denshya/flow` needs the rename:

```ts
// Before
import { Flow } from "@denshya/flow"
const value = new Flow(0)

// After
import { State } from "@denshya/reactive"
const value = new State(0)
```

`FlowArray` became `StateArray`.
