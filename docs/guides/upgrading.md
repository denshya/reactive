---
sidebar_position: 4
---

# Upgrading

## 0.12

### Lazy derivations

`State.to`, `StateArray.to` and `StateArray.map` now attach to their source only while observed. With no observers they compute on read.

What can break:

- Code that relied on a mapping function running on every source change without an active subscription. Call `get()` or keep a subscription.
- Code that expected a detached fork to keep the value set by a manual `fork.set()` forever. The value persists only while the source is unchanged.

What improves:

- Forks owned by removed views no longer stay subscribed to their source.
- Reading a detached fork returns the fresh derived value.

See [Batching and Derivations](./batching.md#lazy-derivations).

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
