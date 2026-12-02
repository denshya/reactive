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

## Own a scope with `State.ownership`

`State.ownership` installs an ambient owner for subscriptions created in a synchronous block. It is the same object as `Signal.ownership`.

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
  using _ = State.ownership.delegate(controller)

  language.subscribe(applyDocumentLanguage)
  language.subscribe(persistLanguage)
}

const controller = new AbortController()
connectLanguage(controller)

controller.abort()
```

`delegate` installs an ambient owner for the synchronous block and restores the previous one on exit. It does not abort the owner. The controller still decides when the subscriptions end.

A plain `{ }` block is a scope too, so you don't need a function. The owner applies only inside the braces:

```ts
const controller = new AbortController()

{
  using _ = State.ownership.delegate(controller)

  language.subscribe(applyDocumentLanguage) // Owned by `controller`.
  language.subscribe(persistLanguage)       // Owned by `controller`.
}

language.subscribe(console.log) // No owner: the block has ended.

controller.abort() // Releases the two subscriptions from the block.
```

Blocks nest. The inner owner applies inside the inner block, and the outer one applies again after it:

```ts
const page = new AbortController()
const dialog = new AbortController()

{
  using _ = State.ownership.delegate(page)
  language.subscribe(applyDocumentLanguage) // Owned by `page`.

  {
    using _ = State.ownership.delegate(dialog)
    language.subscribe(persistLanguage) // Owned by `dialog`.
  }

  language.subscribe(console.log) // Owned by `page` again.
}
```

The effective owner is:

1. An explicit `options.signal`.
2. The ambient owner from `State.ownership.delegate`.
3. None. The subscription lives until you unsubscribe it.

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
- Use `State.ownership.delegate` for synchronous setup blocks with several subscriptions.
- Do not rely on ambient scopes for callbacks that run later.
- Use `StateReadonly` at consumer boundaries.
- Keep the writable state private when callers must not change it.
