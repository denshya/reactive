---
sidebar_position: 7
---

# State machines

Some values are exclusive. A request is idle or pending or successful or failed. It cannot be two of them at once.

`StateFSM` models that kind of value. This guide assumes `State` and `StateFSM` are imported from `@denshya/reactive`.

## Define the states

```ts
const status = new StateFSM<"idle" | "pending" | "success" | "error">("idle")
```

Only one state is active. Set the next state with `set`.

```ts
status.set("pending")
```

## React to an entered state

`when` is an event. It runs when the machine enters a state.

```ts
status.when("pending").subscribe(() => {
  console.log("Entered pending.")
})
```

`when` does not run for the current state on subscribe. It reports transitions.

## Derive a machine from a state

`StateFSM.from` reads one value from a state and follows it.

```ts
type SaveAtom = {
  status: "idle" | "pending" | "success" | "error"
  data: string | undefined
  error: Error | null
}

const save = new State<SaveAtom>({ status: "idle", data: undefined, error: null })
const status = StateFSM.from(save.$.status)
```

`status` starts at the current value and updates when the atom changes. `when` fires only when the selected value changes, so a new object with the same status is not a transition.

The three fields live in one state, so one write updates the whole atom. The writer keeps `status`, `data` and `error` consistent.

`from` subscribes immediately. Pass an owner when the machine has a shorter life than the source.

```ts
const controller = new AbortController()
const status = StateFSM.from(save.$.status, { signal: controller.signal })
```

Other inputs behave like `State.from`.

## Check the current state

`is` returns a read-only boolean observable.

```ts
const pending = status.is("pending")

pending.get() // false

status.set("pending")
pending.get() // true
```

`is` is useful for conditional UI. It stays reactive.

## Map states to view values

`remap` maps each state to a value.

```ts
const label = status.remap({
  idle: "Ready",
  pending: "Saving…",
  success: "Saved",
  error: "Retry",
})
```

`remap` is a `State` derivation, so it updates when `status` changes.

## Do not duplicate the state

Avoid separate booleans for each state.

```ts
const pending = new State(false)
const success = new State(false)
const error = new State(false)
```

These can contradict each other. Use one `StateFSM` and derive the booleans.

```ts
const status = new StateFSM<"idle" | "pending" | "success" | "error">("idle")

const pending = status.is("pending")
const success = status.is("success")
const error = status.is("error")
```

## Rules of thumb

- Use `StateFSM` when states are mutually exclusive.
- Derive the value with `to` or `$` and use `StateFSM.from` for a compound source.
- Use `when` for transitions and side effects.
- Use `is` for reactive booleans.
- Use `remap` for labels and view values.
- Keep one source of truth.
