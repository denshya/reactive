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

## Follow a state

A machine can follow another state. Derive the exclusive value first, then wrap it.

```ts
type Request =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "success"; data: string }
  | { status: "error"; error: Error }

const request = new State<Request>({ status: "idle" })
const status = StateFSM.follow(request.to(value => value.status))
```

`status` reads the current selection and updates when it changes. `when` fires only when the selected value changes, so a new object with the same status is not a transition.

Use `$` for a plain record.

```ts
const user = new State({ name: "Ada", role: "admin" as "admin" | "member" })
const role = StateFSM.follow(user.$.role)
```

`follow` subscribes immediately. Pass an owner when the machine has a shorter life than the source.

```ts
const controller = new AbortController()
const status = StateFSM.follow(
  request.to(value => value.status),
  { signal: controller.signal },
)
```

The source owns the data. The machine is a view of one field, not a second copy to update by hand.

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
- Derive the value with `to` or `$` and use `StateFSM.follow` for a compound source.
- Use `when` for transitions and side effects.
- Use `is` for reactive booleans.
- Use `remap` for labels and view values.
- Keep one source of truth.
