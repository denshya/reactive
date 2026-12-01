# v0.12.0

> Unreleased. `npm latest` is still `0.11.0`. This file is a draft for the
> `v0.12.0` GitHub release.

All-around state engine with signals, fine-grained updates, derived values and
action-driven state.

This release adds the state-management layer: `StateReducer` and `StateRecord`.
It also adds explicit lifetimes with `Ownership` and `Lifespace`, makes derived
states lazy and removes allocations from several hot paths.

```mermaid
flowchart LR
  Signal --> State
  Signal --> Ownership
  State --> StateReducer
  State --> StateRecord
  State --> Lifespace
  Lifespace --> Ownership
  StateReducer --> Handlers["fromHandlers"]
  StateReducer --> Produce["fromProduce"]
  StateRecord --> Local["@local fields"]
  StateRecord --> Action["@action methods"]
```

Install:

```sh
npm install @denshya/reactive@0.12.0
```

## Highlights

- `Ownership`: hard lifetime with an ambient `State.ownership` root.
- `Lifespace`: soft lifetime with suspend and resume. `State.lifespace` is the
  ambient root.
- `StateReducer`: action-driven state with no public `set`.
- `StateRecord`: class-based state with decorated fields and actions.
- `StateReducer.fromHandlers` and `StateReducer.fromProduce` shortcuts.
- Lazy derivations for `State.to`, `StateArray.to` and `StateArray.map`.
- Lower allocation cost in messaging, closures and reconciliation.
- `FlowModel.Collection` now propagates observable fields.

## Lifetimes

`Ownership` is the hard lifetime. It aborts once and never revives.
`Lifespace` is the soft lifetime. It suspends and resumes the work inside it.

### `Ownership`

`State.ownership` is installed internally. Delegate it around a synchronous
setup block:

```ts
const disposal = new AbortController()

using _ = State.ownership.delegate(disposal)

const pending = new State(false)
source.subscribe(render)

// The block keeps the ambient owner. The controller owns the lifetime.
```

`delegate` installs an ambient owner and restores the previous one on exit. It
does not abort the owner. The owner's `signal` is read only when work registers
with it, so an owner can create its signal lazily.

A child ownership aborts with its parent:

```ts
const page = new Ownership
const panel = new Ownership(page)

page.dispose() // The panel is aborted too.
```

`add` releases third-party work when the ownership aborts:

```ts
const ownership = new Ownership

ownership.add(() => socket.close())
ownership.add(subscription)
```

`State.ownedBy` is a deprecated alias for `State.ownership.delegate`.

### `Lifespace`

`State.lifespace` is installed internally. Delegate a space around the work that
should pause:

```ts
const visible = new State(true)
const disposal = new AbortController()
const space = new Lifespace(visible, disposal)

using _ = State.lifespace.delegate(space)

const rows = StateArray.from(source)
rows.subscribe(render)
```

`space.suspend()` unsubscribes the registrations. `space.resume()` subscribes
them again. State-like sources replay the current value. Event signals do not.

```ts
visible.set(false) // suspend
visible.set(true)  // resume
```

Every subscription created in a space is revivable. `State.capture`,
`State.combine`, `StateArray.from`, `StateMap`, `StateRecord` and
`StateReducer` actions register with the active space. Their output freezes
while suspended and catches up on resume.

`space.hold` registers a third-party source explicitly:

```ts
space.hold(source, render, { replay: true })
```

A space is hard-owned by an `Ownership`. Disposing the owner disposes the space.
Suspending never aborts the owner.

## State management

### `StateReducer`

An action-driven state. It owns one value and changes it only by folding an
action through `reduce`. There is no public `set`.

```ts
import { StateReducer } from "@denshya/reactive"

type CounterAction = { type: "increment" } | { type: "add", amount: number }

const counter = new StateReducer<CounterAction, number>((state, action) => {
  if (action.type === "increment") return state + 1
  return state + action.amount
}, 0)

counter.dispatch({ type: "increment" }) // 1
counter.dispatch({ type: "add", amount: 5 }) // 6
counter.get() // 6
```

Two notification paths with different rules:

- `subscribe` fires only when `equals` says the state changed. Default is
  `Object.is`.
- `onAction` fires on every dispatch, including a dispatch that produced an
  equal state. The listener runs after the state update.

`dispatch` returns the next state. `select` derives a value with the same lazy
rules as `State.to`. `readonly` gives a consumer a view without `dispatch`.
Several dispatches inside `State.batch` notify once with the final state.
`toJSON` returns the current state.

Custom equality:

```ts
const shape = new StateReducer(
  (state, action: { x: number, y: number }) => action,
  { x: 0, y: 0 },
  { equals: (previous, next) => previous.x === next.x && previous.y === next.y }
)
```

### `StateReducer.fromHandlers`

Turns a `switch` over `action.type` into a map. Unknown types leave the state
unchanged and notify nobody.

```ts
const counter = StateReducer.fromHandlers<CounterAction, number>(0, {
  increment: state => state + 1,
  add: (state, action) => state + action.amount
})
```

### `StateReducer.fromProduce`

Passes a draft to a producer. The producer may write to the draft or return the
next state.

```ts
const todos = StateReducer.fromProduce<TodoAction, string[]>([], (draft, action) => {
  if (action.type === "add") draft.push(action.title)
  else draft.length = 0
})
```

The draft is a shallow copy. Top-level writes do not touch the previous state.
Nested objects and arrays are shared, so replace them or return a new state
instead of changing them in place.

### `StateRecord`

A class whose fields carry state and whose methods carry actions. The class
itself defines the shape.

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

- `@local` registers a field. Reads return plain values. Writes notify the
  record and the field.
- Registered fields appear in `get()`, `toJSON` and `set()`. Methods never do.
- `@action` runs the method body in one `State.batch` and then emits
  `{ name, args }` to `onAction`. Several field writes in one method notify
  once.
- `$` gives per-field observables. A write through `$` goes back into the
  record, so there is one source of truth.
- `set` accepts a partial snapshot or a function from the current snapshot.
- `readonly` gives a view without `set` or actions.
- `fromJSON` calls `new this()` then applies the data. A record with required
  constructor arguments needs another path.
- Field states participate in `State.capture`.

```ts
counter.$.count.set(4)
counter.$.count.set(current => current + 1)
counter.set(state => ({ count: state.count + 1 }))

JSON.stringify(counter) // {"count":4,"label":"incremented"}
const restored = Counter.fromJSON({ count: 7 })
```

### Decorators

`@local` and `@action` follow standard decorators. That requires
`experimentalDecorators: false` and `useDefineForClassFields: true`.

`@local accessor count = 0` is the efficient form. The accessor lives on the
prototype, so the record does not define one per instance. `@local count = 0`
also works and installs an own accessor after field initialization.

Both decorators still accept the legacy `(prototype, key, descriptor)`
signature, so older code keeps working.

## Lazy derived states

`State.to`, `StateArray.to` and `StateArray.map` now attach to their source only
while someone observes the result. With no observers they read from the source
on demand.

```ts
const source = new State(1)
const double = source.to(value => value * 2)

double.get() // 2, computed now
source.set(3)
double.get() // 6, computed from the source on read
```

Behavior to know about:

- The mapping function no longer runs eagerly for every source change while
  nobody observes the fork. Code that depends on the side effect of the mapping
  function should call `get()` or keep a subscription.
- A manual `fork.set()` value persists while the source is unchanged. The next
  source change makes the fork stale, and the following read pulls the derived
  value from the source.
- `subscribeImmediate` reads through `get()`, so it sees the fresh derived
  value.

This removes the leak where a fork owned by a removed view stayed subscribed to
its source forever.

## Internal performance

No API change in this section.

- `CallbackList` replaces the callback array in `Messager` and `Emitter`.
  Removal blanks a slot and leaves a tombstone. Tombstones compact after a
  dispatch or when they outnumber live callbacks. A single callback lives in a
  field, so a list with one subscriber allocates no arrays.
- `Emitter.dispatch` accepts an empty payload.
- `ClosureSignal` reuses dispatch buffers and captures in a batch.
- `ClosureParticipant` allocation is lazy. A signal that is never captured inside
  a closure does not allocate one.
- `StateReconciler.IDENTITY` keeps object keys in a `WeakMap` and primitive keys
  in a `Map`. Mapped object keys are no longer retained by the reconciler cache.
- `Signal.subscribe` handles an aborted `AbortSignal` through one helper.
  Manual unsubscribe removes the abort listener, so settled subscriptions are
  not retained by a long-lived owner.
- `State.to` and `StateArray.to` read through `get()` when building a fork and
  when pulling a detached value. A nested fork over a detached derived state no
  longer starts from a stale value.
- `State.is` evaluates its predicate against `get()`, so a predicate on a
  detached derived state sees the current value.
- `Signal.set` with an updater reads the current value through `get()`.

## Fixes

- `FlowModel.Collection` returned early on a non-observable property, so
  observable fields never reached committed state. It now skips only the
  non-observable property and continues.
- A subscriber that threw stopped every subscriber after it. A state's other
  observers, such as DOM bindings, missed the update. Every subscriber now runs.
  The error is rethrown after the dispatch: one error as is, several errors as
  an `AggregateError`.

## Build and tooling

- Type declarations are built with `oxc-transform` through
  `scripts/build-types.ts`. `tsup` is removed.
- `isolatedDeclarations` is enabled, so exported values carry explicit return
  types.
- `useDefineForClassFields` is on and `experimentalDecorators` is off.
- New scripts: `bench`, `build:watch`, `test-pack`.
- `src/__perf__` is replaced by the `benchmarks/` directory. Run
  `bun run bench`.
- Several internal classes gained explicit return types for isolated
  declarations. No runtime change.

## Upgrade notes

- `State.ownedBy` still works but is deprecated. Use
  `State.ownership.delegate(owner)`.
- Every subscription created inside a `Lifespace` is revivable. There is no
  per-subscription opt-out. To keep work running while a space is suspended,
  delegate an always-active space around it, or create it outside any space.
- Third-party observables are not registered with a `Lifespace` automatically.
  Use `space.hold` for them.
- If your `tsconfig` sets `experimentalDecorators: true`, `StateRecord`
  decorators still work through the legacy signature. Switch to standard
  decorators to get the `accessor` form.
- Derived states are lazy now. Review code that relied on the mapping function
  running on every source change without an active subscription.
- `StateReducer` has no `set`. Route all writes through `dispatch`.
- A throwing subscriber no longer stops later subscribers. `set` and
  `dispatch` still throw synchronously, after all subscribers ran. If several
  subscribers throw, the caller gets an `AggregateError` with all of them in
  `errors`.

## Validation

`bun test` passes: 180 tests across 18 files.
