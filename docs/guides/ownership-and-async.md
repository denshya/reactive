---
sidebar_position: 5
---

# Ownership and async operations

These notes cover the subscription ownership and async operation APIs added to `@denshya/reactive`.

Examples use these declarations:

```ts
import { AsyncOperation, State, StateFSM } from "@denshya/reactive"
import Tama from "@denshya/tama"

type Language = "en" | "ru"
type Issue = { id: number; title: string }

const language = new State<Language>("en")

function applyDocumentLanguage(next: Language): void {
  document.documentElement.lang = next
}

function persistLanguage(next: Language): void {
  localStorage.setItem("language", next)
}
```

## Subscription ownership

`subscribe` accepts an owner with a `signal`:

```ts
const controller = new AbortController()
const state = new State(0)

state.subscribe(value => {
  console.log(value)
}, { signal: controller.signal })

state.set(1)
controller.abort()
state.set(2) // Not delivered.
```

An explicit owner wins over an ambient owner.

## Ambient ownership

`State.ownedBy` sets the owner for subscriptions created inside a synchronous block:

```ts
function LanguageRoot(this: Tama.Component) {
  using _ = State.ownedBy(this.disposal)

  language.subscribe(applyDocumentLanguage)
  language.subscribe(persistLanguage)

  return <div>...</div>
}
```

`State.ownedBy` does not unsubscribe anything. It only sets the current owner. The owner signal performs cleanup later.

The effective owner is:

1. Explicit `options.signal`.
2. Ambient owner from `State.ownedBy`.
3. No owner.

Keep ambient ownership to synchronous setup. Subscriptions created in timers or promises need an explicit owner.

## Captures and collections

`State.capture` accepts an owner:

```ts
type Task = { status: "open" | "done" }
const tasks = new State<Task[]>([])

function TaskList(this: Tama.Component) {
  const visible = State.capture(() => {
    return tasks.use().filter(task => task.status === "open")
  }, { signal: this.disposal.signal })

  return <ul>{visible.to(list => list.map(task => <li>{task.status}</li>))}</ul>
}
```

`StateArray.from` and `StateArray.fromAsync` accept the same owner.

## `subscribeAndRun`

`subscribeImmediate` is renamed to `subscribeAndRun`:

```ts
language.subscribeAndRun(applyDocumentLanguage, this.disposal)
```

The callback runs with the current value, then on updates. `subscribeImmediate` remains as a deprecated alias.

## `StateReadonly`

`StateReadonly<T>` keeps the read surface:

```ts
type StateReadonly<T> = Pick<State<T>, "get" | "subscribe">
```

Use it when a component may observe state but must not write it.

```tsx
function LanguageBadge(this: Tama.Component, props: { language: StateReadonly<Language> }) {
  const label = new State("")

  props.language.subscribe(next => {
    label.set(next === "en" ? "English" : "Русский")
  }, { signal: this.disposal.signal })

  return <span>{label}</span>
}
```

A writable `State<T>` is assignable to `StateReadonly<T>`.

## `StateFSM`

`StateFSM` now extends `State`:

```ts
const status = new StateFSM<"idle" | "pending" | "success" | "error">("idle")

status.when("pending").subscribe(() => {
  console.log("entered pending")
})

const pending = status.is("pending")
const label = status.remap({
  idle: "Ready",
  pending: "Saving…",
  default: "Done",
})
```

`when` is still an event. `is` returns a read-only boolean observable. `to` and `remap` come from `State`.

## `AsyncOperation`

`AsyncOperation` owns one async operation.

```ts
async function saveIssue(id: number, signal: AbortSignal): Promise<Issue> {
  const response = await fetch(`/api/issues/${id}`, { method: "PUT", signal })
  return response.json()
}

const save = new AsyncOperation<Issue>()
const issue = await save.run(signal => saveIssue(1, signal))
```

Sources:

- `status`: `idle | pending | success | error`
- `data`: last successful result
- `error`: last failure

There are no separate `pending`, `success` or `failure` states. Use `status.is("pending")` when a boolean is needed.

```ts
const label = save.status.remap({
  idle: "Save",
  pending: "Saving…",
  success: "Saved",
  error: "Retry",
})
```

Cancellation takes an `Error`:

```ts
save.cancel(new Error("User left the page"))
```

`dispose` is synchronous and idempotent. It cancels the active run and prevents future runs. It does not clear `data` or `error`.

```tsx
function SaveButton(this: Tama.Component) {
  const save = new AsyncOperation<Issue>()
  this.disposal.add(save)

  return (
    <button on={{ click: () => void save.run(signal => saveIssue(1, signal)) }}>
      Save
    </button>
  )
}
```

There is no `Symbol.asyncDispose`. There is no asynchronous resource to release.

## Tests

The implementation is covered by:

- `src/__tests__/Ownership.test.ts`
- `src/__tests__/AsyncOperation.test.ts`
- `src/__tests__/StateFSM.test.ts`

Run:

```sh
bun test
```
