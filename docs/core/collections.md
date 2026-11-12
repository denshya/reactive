---
sidebar_position: 2
---

# Collections

State is not limited to single values. The library ships containers for arrays, maps, booleans and finite state machines. They share the same subscription model as `State`.

## `StateArray`

An observable array with convenience methods.

```ts
import { StateArray } from "@denshya/reactive"

const list = new StateArray([1, 2, 3])

list.subscribe(values => console.log(values))

list.push(4) // Logs [1, 2, 3, 4].
list.splice(1, 1) // Logs [1, 3, 4].
```

### Read and write

```ts
list.get() // Current array.
list.set([5, 6]) // Replace the array.
list.at(0) // State of the item at index 0.
```

`at` accepts a plain index or a reactive source:

```ts
const index = new State(1)
const item = list.at(index) // Follows both the index and the array.
```

By default `at` returns `State<T | undefined>` and reads like `array.at(index)`. Pass `"direct"` to use bracket access and get `State<T>`:

```ts
const first = list.at(0, "direct") // State<number>
```

### Transform

`map` returns a `StateArray` of mapped values. It follows the source array, and the mapping function runs again when the source changes.

```ts
const doubled = list.map(value => value * 2)
```

`to` returns a single `State` of the transformed array, same as `State.to`:

```ts
const count = list.to(values => values.length)
```

Both derivations are lazy in `0.12` and later. They attach to the source only while observed.

### Iterate

`StateArray` is iterable:

```ts
for (const value of list) {
  console.log(value)
}
```

### Create from a source

```ts
const fromOther = StateArray.from(otherState)
const fromPromise = StateArray.fromAsync(promiseState)
```

`from` copies the current value and follows updates. `null` and `undefined` become an empty array.

### Reconciliation

Assign a `StateReconciler` before `map` to reuse mapped values for surviving items:

```ts
list.reconciler = StateReconciler.IDENTITY
const views = list.map(value => createView(value))
```

See [Reconciliation](./reconciliation.md).

## `StateMap`

A `Map` that notifies subscribers after every mutation.

```ts
import { StateMap } from "@denshya/reactive"

const users = new StateMap<string, { name: string }>([
  ["1", { name: "FrameMuse" }]
])

users.subscribe(map => console.log(map.size))

users.set("2", { name: "Denshya" })
users.delete("1")
users.clear()
```

### Write forms

`set` accepts three shapes:

```ts
users.set("3", { name: "Reactive" })
users.set([["4", { name: "Signal" }]])
users.set({ "5": { name: "Store" } })
```

All forms notify once.

### Observe a key

`get$` returns a `State` that follows both the key and the map:

```ts
const selectedId = new State("2")
const selected = users.get$(selectedId)

selected.get() // users.get(selectedId.current)

users.set("2", { name: "Updated" })
selected.get() // { name: "Updated" }
```

A `null` or `undefined` key produces `undefined`. The state detaches from the map when its last observer leaves.

### Create a map

```ts
const fromRecord = StateMap.fromJSON({ a: 1, b: 2 })
const fromList = StateMap.fromIterable(list) // Uses item.id as the key.
const fromList2 = StateMap.fromIterable(list, item => item.slug)
```

`fromIterable` adds the current values and adds new ones as the source changes. It does not delete entries that disappear from the source. Call `delete` or `clear` for that.

### Serialize

`StateMap.toJSON` returns a plain record:

```ts
JSON.stringify(StateMap.fromJSON({ a: 1 })) // {"a":1}
```

## `StateBoolean`

A `State<boolean>` with two conveniences:

```ts
import { StateBoolean } from "@denshya/reactive"

const enabled = new StateBoolean(false)

enabled.toggle() // true
enabled.negated.get() // false
```

`negated` is a derived state, so it stays in sync with the source.

## `StateFSM`

A finite state machine built on `EventSignal` and `Emitter`.

```ts
import { StateFSM } from "@denshya/reactive"

type Mode = "idle" | "walking" | "running"

const mode = new StateFSM<Mode>("idle")

mode.when("walking").subscribe(() => {
  console.log("Started walking")
})

mode.set("walking")
mode.get() // "walking"
```

`when(state)` fires when the machine enters that state. `subscribe` fires on every state change.

> [!NOTE]
> `when` is event based. It fires once per `set`, even inside `State.batch`. It is not coalesced.
