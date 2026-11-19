---
sidebar_position: 6
---

# Async operations

An async operation has a lifecycle. It starts idle, becomes pending, and ends in success or error. It may also be cancelled.

`AsyncOperation` keeps that lifecycle in one place. This guide assumes `AsyncOperation` and `State` are imported from `@denshya/reactive`.

## Declare an operation

An `AsyncOperation` is declared once and reused. It usually lives on a controller, a store or a module, next to the state it describes.

```ts
type Issue = { id: number; title: string }

async function saveIssue(id: number, signal: AbortSignal): Promise<Issue> {
  const response = await fetch(`/api/issues/${id}`, {
    method: "PUT",
    signal,
  })

  return response.json()
}

class IssueEditor {
  readonly save = new AsyncOperation<Issue>(signal => saveIssue(1, signal))
}
```

The constructor factory receives an `AbortSignal`. Pass it to `fetch` or any API that supports cancellation.

## Run it

```ts
const editor = new IssueEditor()
const issue = await editor.save.run()
```

`run` also accepts a factory. It overrides the constructor factory for that run.

```ts
const issue = await editor.save.run(signal => saveIssue(2, signal))
```

The same instance handles every save. Each call returns a promise for that run and updates the shared sources.

An `AsyncOperation` exposes three sources:

- `status`: `idle`, `pending`, `success` or `error`
- `data`: the result of the current or last run
- `error`: the last failure

There are no separate `pending`, `success` or `failure` states. `status` is the source for all of them.

## Every run starts fresh

`run` clears `data` and `error` before it starts. It sets `status` to `pending`.

```ts
await editor.save.run()

const issue = editor.save.data.get()
```

## Latest run wins

A new run replaces the active run.

```ts
const first = editor.save.run(signal => saveIssue(1, signal))
const second = editor.save.run(signal => saveIssue(2, signal))

// `first` rejects with an OperationCancelledError.
```

The replaced run cannot write its result. Only the latest run updates `data`, `error` and `status`.

## Derive UI values

Use `status.is(...)` when you need a boolean.

```ts
const saving = editor.save.status.is("pending")
```

Use `status.remap(...)` when you need a label or view value.

```ts
const label = editor.save.status.remap({
  idle: "Save",
  pending: "Saving…",
  success: "Saved",
  error: "Retry",
})
```

## Read the result

```ts
const issue = editor.save.data.get()
const error = editor.save.error.get()
```

`data` is cleared at the start of every run. A failed run leaves `data` undefined and stores the failure in `error`.

## Cancel a run

Cancellation takes an `Error`.

```ts
editor.save.cancel(new Error("User left the page"))
```

The active promise rejects with that reason. `status` returns to `idle`. `error` is cleared. The operation stays usable, so the next run works as usual.

## Dispose

Disposal ends the operation, not the run. It belongs to the lifetime of the owner.

```ts
class IssueEditor {
  readonly save = new AsyncOperation<Issue>(signal => saveIssue(1, signal))

  dispose(): void {
    this.save.dispose()
  }
}
```

`dispose` is synchronous and idempotent. It cancels the active run and rejects future runs.

`AsyncOperation` implements `Disposable`, so a scope that owns one directly can hold it with `using`. Most code does not need that, because the operation lives as long as its owner.

In practice, a class or a component owns the operation and calls `dispose` from its own teardown. Do not dispose it just because a run ended.

There is no `Symbol.asyncDispose`; disposal is synchronous.

## Rules of thumb

- Declare one `AsyncOperation` per action and reuse it.
- Pass the task factory to the constructor when it is stable.
- Pass a factory to `run` when it changes per call.
- Use `status.is(...)` instead of storing duplicate booleans.
- Use `status.remap(...)` for labels and view values.
- Pass the provided signal to the underlying request.
- Call `cancel` with an `Error` to stop one run.
- Call `dispose` when the owner ends.
