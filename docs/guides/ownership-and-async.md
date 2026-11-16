---
sidebar_position: 5
---

# Ownership and async operations

A subscription is a resource. It stays active until you release it. If a component creates a subscription and never releases it, the subscription can keep old state alive after the component is gone.

This guide shows how to tie subscriptions and async work to an owner. The examples assume `State`, `StateFSM`, `AsyncOperation` and `Tama` are imported.

## Own a subscription with a signal

Any subscription can take an owner with a `signal`.

```ts
const counter = new State(0)
const controller = new AbortController()

counter.subscribe(value => {
  console.log(value)
}, { signal: controller.signal })

counter.set(1) // Logs 1.
controller.abort()
counter.set(2) // No log.
```

The owner is anything with a `signal`. When that signal aborts, the subscription releases itself.

Inside a Tama component, `this.disposal` already has a signal.

```ts
type Theme = "light" | "dark"
const theme = new State<Theme>("light")

function applyTheme(next: Theme): void {
  document.documentElement.dataset.theme = next
}

function ThemeRoot(this: Tama.Component) {
  theme.subscribeAndRun(applyTheme, this.disposal)

  return <div>...</div>
}
```

## Set an ambient owner

A setup block often creates several subscriptions. Passing the owner to each call is noisy. `State.ownedBy` sets the owner for the block.

```ts
type Language = "en" | "ru"
const language = new State<Language>("en")

function applyDocumentLanguage(next: Language): void {
  document.documentElement.lang = next
}

function persistLanguage(next: Language): void {
  localStorage.setItem("language", next)
}

function LanguageRoot(this: Tama.Component) {
  using _ = State.ownedBy(this.disposal)

  language.subscribe(applyDocumentLanguage)
  language.subscribe(persistLanguage)

  return <div>...</div>
}
```

`using` ends the collection scope. It does not cancel the subscriptions. `this.disposal` cancels them when the component leaves.

The effective owner is:

1. An explicit `options.signal`.
2. The ambient owner from `State.ownedBy`.
3. No owner.

Keep ambient ownership to synchronous setup. A subscription created later needs an explicit owner.

```ts
const controller = new AbortController()

setTimeout(() => {
  language.subscribe(persistLanguage, { signal: controller.signal })
})
```

## Capture derived state

`State.capture` records every `use()` call in a closure. The result updates when a dependency changes. An owner stops the capture when the component leaves.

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

## Run with the current value

A common pattern is to apply the current value and then subscribe to future values.

```ts
theme.subscribe(applyTheme)
applyTheme(theme.get())
```

`subscribeAndRun` does both in one call.

```ts
function ThemeRoot(this: Tama.Component) {
  theme.subscribeAndRun(applyTheme, this.disposal)

  return <div>...</div>
}
```

The callback runs with the current value, then on every update.

Older code may use `subscribeImmediate`. It is a deprecated alias for `subscribeAndRun`.

## Keep writes behind a read-only boundary

`StateReadonly<T>` is the read surface of a state.

```ts
type StateReadonly<T> = Pick<State<T>, "get" | "subscribe">
```

A writable `State<T>` is assignable to `StateReadonly<T>`. Use the read-only type when a component may observe state but must not write it.

```tsx
function LanguageSwitcher(props: { language: State<Language> }) {
  return (
    <select
      value={props.language.to(String)}
      on={{
        change: (event: Event) => {
          const select = event.currentTarget as HTMLSelectElement
          props.language.set(select.value as Language)
        },
      }}
    >
      <option value="en">English</option>
      <option value="ru">Русский</option>
    </select>
  )
}

function LanguageBadge(this: Tama.Component, props: { language: StateReadonly<Language> }) {
  const label = new State("")

  props.language.subscribe(next => {
    label.set(next === "en" ? "English" : "Русский")
  }, { signal: this.disposal.signal })

  // props.language.set("ru") // Type error: `set` is not on StateReadonly.
  return <span>{label}</span>
}
```

The owner decides which interface each component receives.

```tsx
function LanguagePanel(this: Tama.Component) {
  const language = new State<Language>("en")

  return (
    <div>
      <LanguageSwitcher language={language}/>
      <LanguageBadge language={language}/>
    </div>
  )
}
```

## Model exclusive states with `StateFSM`

Use `StateFSM` when only one state can be active.

```ts
const status = new StateFSM<"idle" | "pending" | "success" | "error">("idle")
```

`when` is an event. It runs when the state machine enters a state.

```ts
status.when("pending").subscribe(() => {
  console.log("Entered pending.")
})
```

`is` returns a read-only boolean observable.

```ts
const pending = status.is("pending")
```

`remap` maps each state to a view value.

```ts
const label = status.remap({
  idle: "Ready",
  pending: "Saving…",
  success: "Saved",
  error: "Retry",
})
```

Do not create separate `pending`, `success` and `error` states. `status` is the source for all three.

## Track one async operation

`AsyncOperation` tracks one piece of async work.

```ts
type Issue = { id: number; title: string }

async function saveIssue(id: number, signal: AbortSignal): Promise<Issue> {
  const response = await fetch(`/api/issues/${id}`, { method: "PUT", signal })
  return response.json()
}

const save = new AsyncOperation<Issue>()
const issue = await save.run(signal => saveIssue(1, signal))
```

It exposes three sources:

- `status`: `idle`, `pending`, `success` or `error`
- `data`: the last successful result
- `error`: the last failure

Use `status.is(...)` when you need a boolean and `status.remap(...)` when you need a view value.

```ts
const saveLabel = save.status.remap({
  idle: "Save",
  pending: "Saving…",
  success: "Saved",
  error: "Retry",
})
```

Cancellation takes an `Error`.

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

## Rules of thumb

- Give every long-lived subscription an owner.
- Use `State.ownedBy` for setup blocks with several subscriptions.
- Keep ambient ownership synchronous.
- Use `StateReadonly` at component boundaries.
- Derive booleans from `StateFSM` status instead of storing duplicates.
- Use `AsyncOperation` for one-off async work.
- Attach async operations to `this.disposal` or call `dispose`.
