---
sidebar_position: 5
---

# Subscriptions and ownership

A subscription is a resource. It stays active until you release it. The library cannot know when you are done with it, so you pass an owner.

This guide assumes `State`, `StateArray` and `StateReadonly` are imported from `@denshya/reactive`.

## Own a subscription with a signal

Any subscription can take an owner with a `signal`.

```ts
const theme = new State<"light" | "dark">("light")
const controller = new AbortController()

theme.subscribe(value => {
  document.documentElement.dataset.theme = value
}, { signal: controller.signal })

controller.abort()
```

When the signal aborts, the subscription releases itself. An `AbortController` is the standard owner, but any object with a `signal` works.

## Run with the current value

A common pattern is to apply the current value and then follow updates.

```ts
const theme = new State<"light" | "dark">("light")
const controller = new AbortController()

function applyTheme(value: "light" | "dark"): void {
  document.documentElement.dataset.theme = value
}

applyTheme(theme.get())
theme.subscribe(applyTheme, { signal: controller.signal })
```

`subscribeAndRun` does both in one call.

```ts
theme.subscribeAndRun(applyTheme, { signal: controller.signal })
```

The callback runs with the current value, then on every update.

Older code may use `subscribeImmediate`. It is a deprecated alias for `subscribeAndRun`.

## Set an ambient owner

A setup block often creates several subscriptions. `State.ownedBy` sets the owner for the block.

```ts
type Language = "en" | "ru"
const language = new State<Language>("en")

function applyDocumentLanguage(value: Language): void {
  document.documentElement.lang = value
}

function persistLanguage(value: Language): void {
  localStorage.setItem("language", value)
}

function connectLanguage(controller: AbortController): void {
  using _ = State.ownedBy(controller)

  language.subscribe(applyDocumentLanguage)
  language.subscribe(persistLanguage)
}

const controller = new AbortController()
connectLanguage(controller)

controller.abort()
```

`using` ends the collection scope. It does not cancel the subscriptions. The controller cancels them when you call `abort`.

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

`State.capture` records every `use()` call in a closure. The result updates when a dependency changes. An owner stops the capture.

```ts
type Task = { status: "open" | "done" }
const tasks = new State<Task[]>([])
const controller = new AbortController()

const openTasks = State.capture(() => {
  return tasks.use().filter(task => task.status === "open")
}, { signal: controller.signal })

controller.abort()
```

`StateArray.from` and `StateArray.fromAsync` accept the same owner.

```ts
const source = new State<number[]>([1])
const controller = new AbortController()

const values = StateArray.from(source, { signal: controller.signal })
```

## Keep writes behind a read-only boundary

`StateReadonly<T>` is the read surface of a state. It keeps `get` and `subscribe` and drops `set`.

A writable `State<T>` is assignable to `StateReadonly<T>`. Use the read-only type when a consumer may observe state but must not write it.

```ts
class LanguageController {
  private readonly writable = new State<Language>("en")
  readonly language: StateReadonly<Language> = this.writable.readonly

  select(next: Language): void {
    this.writable.set(next)
  }
}
```

The controller owns the writable state. Consumers receive `language` and can call `get` and `subscribe`, but not `set`.

## Release rules

- Give every long-lived subscription an owner.
- Use `State.ownedBy` for synchronous setup blocks with several subscriptions.
- Do not rely on ambient ownership for callbacks that run later.
- Use `StateReadonly` at consumer boundaries.
- Keep the writable state private when callers must not change it.
