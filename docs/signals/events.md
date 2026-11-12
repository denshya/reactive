---
sidebar_position: 2
---

# Events and Messaging

Below the signals sit three small primitives: `Emitter`, `Messager` and `Notifier`. Use them to build your own observable structures.

## `Emitter`

A key-based event emitter.

```ts
import { Emitter } from "@denshya/reactive"

interface Events {
  add: number
  save: void
}

const emitter = new Emitter<Events>()

emitter.when("add").subscribe(value => console.log(value))
emitter.dispatch("add", 1)
```

### `when`

Returns a subscribable for one event:

```ts
const subscription = emitter.when("save").subscribe(() => {
  console.log("saved")
})

subscription.unsubscribe()
```

### `once`

Runs a listener once, then removes it:

```ts
emitter.once("save", () => console.log("saved once"))
```

### `until`

Returns a promise for the next event:

```ts
const value = await emitter.until("add", 1000)
```

The second argument is a timeout in milliseconds. The default is 15 seconds. The promise rejects when the timeout passes.

### `dispatch`

Sends an event with optional payload:

```ts
emitter.dispatch("add", 2)
emitter.dispatch("save") // Empty payload.
```

### `subscribe`

Subscribes to every event:

```ts
emitter.subscribe(source => {
  console.log("something happened", source)
})
```

## `Messager`

A dispatcher for a single message stream. Signals use it internally.

```ts
import { Messager } from "@denshya/reactive"

const messager = new Messager<number>()

const subscription = messager.subscribe(value => console.log(value))
messager.dispatch(1)

subscription.unsubscribe()
```

`Messager` also exposes two hooks used by derived states:

- `onActive` runs when the first subscriber arrives.
- `onEmpty` runs when the last subscriber leaves.

They are internal, but they explain how a derived state attaches to its source only while observed.

## `Notifier`

A `Messager` for empty messages:

```ts
import { Notifier } from "@denshya/reactive"

const notifier = new Notifier()

notifier.subscribe(() => console.log("notified"))
notifier.dispatch()
```

Use it when only the fact of an event matters.

## Batching

`Emitter` and `Notifier` dispatch once per call. `State.batch` does not merge their notifications. Only state primitives coalesce.

```ts
State.batch(() => {
  emitter.dispatch("add", 1)
  emitter.dispatch("add", 2)
})
// Two notifications.
```

If you need one notification per transaction, dispatch after the batch or collect values and dispatch once.
