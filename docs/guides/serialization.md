---
sidebar_position: 2
---

# Serialization

Every state primitive implements `toJSON`, which returns a plain value. `JSON.stringify` therefore works without custom replacers.

```ts
import { State, StateArray, StateMap } from "@denshya/reactive"

const payload = {
  bool: new State(true),
  string: new State("text"),
  record: new State({ foo: "bar" }),
  array: new StateArray([1, 2, 3]),
  map: StateMap.fromJSON({ key: "value" })
}

JSON.stringify(payload)
```

```json
{
  "bool": true,
  "string": "text",
  "record": { "foo": "bar" },
  "array": [1, 2, 3],
  "map": { "key": "value" }
}
```

## By type

| Type | `toJSON` output |
| --- | --- |
| `State` | Current value |
| `StateArray` | Plain array |
| `StateMap` | Plain record |
| `StateBoolean` | Boolean |
| `StateFSM` | Current state |
| `StateReducer` | Current state |
| `StateRecord` | Registered fields only |
| `EventSignal` | Current value |

Methods are never serialized. `StateRecord` includes only fields registered with `@local`.

## Restoring

Plain constructors accept plain data:

```ts
new State({ foo: "bar" })
new StateArray([1, 2, 3])
```

Containers with dedicated parsers:

```ts
StateMap.fromJSON({ a: 1, b: 2 })
StateMap.fromIterable(list) // Keyed by item.id.
```

`StateRecord` has a static `fromJSON`:

```ts
class Settings extends StateRecord {
  @local accessor theme = "light"
  @local accessor density = "comfortable"
}

const settings = Settings.fromJSON({ theme: "dark" })
settings.get() // { theme: "dark", density: "comfortable" }
```

Fields absent from the data keep their declared values.

> [!NOTE]
> `StateRecord.fromJSON` calls `new this()`, so it cannot restore a record that requires constructor arguments. Build the record first, then call `set`.

## Snapshot a record

`StateRecord.get()` returns a plain snapshot:

```ts
const snapshot = settings.get()
settings.set(snapshot)
```

The snapshot is a new object on every read. Nested values inside fields are shared with the record, so clone them if the consumer may mutate them.

## State of a promise

A `State<Promise<T>>` serializes as an empty object, because a promise has no JSON representation. Await the promise before serializing, or keep resolved data in a separate state.
