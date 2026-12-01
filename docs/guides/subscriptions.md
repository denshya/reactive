---
sidebar_position: 5
---

# Subscriptions and ownership

A subscription is a resource. It stays active until you release it. The library cannot know when you are done with it, so you pass an owner.

This guide assumes `State`, `StateArray`, `StateReadonly`, `Ownership` and `Lifespace` are imported from `@denshya/reactive`.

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

## Own a scope with `Ownership`

`Ownership` is the hard lifetime. It aborts once and never revives.

`State.ownership` is installed internally, so there is always a root.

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

`State.ownedBy` is a deprecated alias for `State.ownership.delegate`.

A child ownership aborts with its parent:

```ts
const page = new Ownership
const panel = new Ownership(page)

page.dispose() // The panel is aborted too.
```

`Ownership.add` releases third-party work:

```ts
const ownership = new Ownership

ownership.add(() => socket.close())
ownership.add(subscription)
```

The effective owner is:

1. An explicit `options.signal`.
2. The ambient owner from `State.ownership.current`.
3. The root ownership.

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

## Suspend and resume with `Lifespace`

`Ownership` answers "should this exist?". `Lifespace` answers "should this be connected right now?".

`State.lifespace` is installed internally. Delegate a space around a setup block:

```ts
const visible = new State(true)
const space = new Lifespace(visible, controller)

using _ = State.lifespace.delegate(space)

source.subscribe(render)
```

`space.suspend()` unsubscribes the work created in the space. `space.resume()` subscribes it again and replays the current value for state-like sources. Event signals are not replayed.

The `active` state controls the space. Setting it to `false` suspends, `true` resumes.

```ts
visible.set(false) // suspend
visible.set(true)  // resume
```

`space.hold` registers a third-party source explicitly:

```ts
space.hold(source, render, { replay: true })
```

Subscriptions created in a space are revivable by default. Opt out with:

```ts
source.subscribe(render, { revivable: false })
```

`State.capture`, `State.combine`, `StateArray.from` and the state classes register with the active space. Their output freezes while the space is suspended and catches up on resume.

A space is hard-owned by an `Ownership`. Disposing the owner disposes the space. Suspending never aborts the owner.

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
- Use `State.lifespace.delegate` for views that can be hidden and shown again.
- Use `revivable: false` for work that must not pause.
- Do not rely on ambient scopes for callbacks that run later.
- Use `StateReadonly` at consumer boundaries.
- Keep the writable state private when callers must not change it.
