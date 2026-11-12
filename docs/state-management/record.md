---
sidebar_position: 2
---

# State Record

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

## Fields

`@local` registers a field.

```ts
@local accessor count = 0
```

Reads return plain values. Writes notify the record and the field. Registered fields appear in `get()`, `toJSON` and `set()`. Methods never appear in a snapshot.

## Actions

`@action` wraps a method.

```ts
@action add(amount: number) {
  this.count += amount
}
```

The body runs inside one `State.batch`, so several field writes notify once. After the body, the record emits `{ name, args }` to `onAction` listeners.

```ts
counter.onAction(action => console.log(action)) // { name: "increment", args: [] }
```

## Observe

```ts
counter.subscribe(state => console.log(state)) // The whole record, minus methods.
counter.$.count.subscribe(count => console.log(count)) // One field.
```

`$` returns per-field observables. A write through `$` goes back into the record, so there is one source of truth:

```ts
counter.$.count.set(4)
counter.$.count.set(current => current + 1)
```

`use` reads the whole record inside `State.capture` and tracks every field. `select` derives a value from the snapshot:

```ts
const doubled = counter.select(state => state.count * 2)
const alsoDoubled = State.capture(() => counter.use().count * 2)
```

## Set

`set` accepts a partial snapshot or a function from the current snapshot:

```ts
counter.set({ count: 10 })
counter.set(state => ({ count: state.count + 1 }))
```

Writes inside `set` are batched, so the record notifies once.

## Read-only view

`readonly` gives a consumer `get` and `subscribe` without `set` or actions:

```ts
const view = counter.readonly
view.get()
view.subscribe(console.log)
```

## Serialization

`toJSON` returns the registered fields:

```ts
JSON.stringify(counter) // {"count":4,"label":"incremented"}
```

`fromJSON` creates a record and applies the data:

```ts
const restored = Counter.fromJSON({ count: 7 })
```

`fromJSON` calls `new this()`, then applies the data. A record with required constructor arguments needs another path.

Fields also participate in `State.capture`. A capture that calls `record.$.count.use()` subscribes to that field. Use `record.use()` to track every field.

## Decorators

`@local` and `@action` follow the standard decorator proposal. That requires:

```json title="tsconfig.json"
{
  "compilerOptions": {
    "experimentalDecorators": false,
    "useDefineForClassFields": true
  }
}
```

### Accessor form

```ts
@local accessor count = 0
```

This is the efficient form. The accessor lives on the prototype, so the record does not define one per instance.

### Field form

```ts
@local count = 0
```

This also works. It installs an own accessor after field initialization.

### Legacy decorators

Both decorators accept the legacy `(prototype, key, descriptor)` signature:

```ts
class Legacy extends StateRecord {
  declare count: number

  constructor() {
    super()
    this.count = 0
  }

  increment() {
    this.count++
  }
}

local(Legacy.prototype, "count")
Object.defineProperty(
  Legacy.prototype,
  "increment",
  action(Legacy.prototype, "increment", Object.getOwnPropertyDescriptor(Legacy.prototype, "increment")!)
)
```

Legacy support keeps older code working. Prefer the standard form for new code.

## API

```ts
class StateRecord {
  get(): StateRecordSnapshot<this>
  get current(): StateRecordSnapshot<this>
  use(): StateRecordSnapshot<this>
  select<U>(selector: (state: StateRecordSnapshot<this>) => U): State<U>
  set(patch: StateRecordPatch<this>): void
  subscribe(listener: (value: StateRecordSnapshot<this>) => void, options?: ObservableOptions): Unsubscribe
  onAction(listener: (action: StateRecordAction) => void, options?: ObservableOptions): Unsubscribe
  get $(): StateRecordSelector<this>
  get readonly(): AccessorGet<StateRecordSnapshot<this>> & Subscriptable<StateRecordSnapshot<this>>
  toJSON(): StateRecordSnapshot<this>
  static fromJSON<T extends StateRecord>(data: Partial<StateRecordSnapshot<T>>): T
}
```
