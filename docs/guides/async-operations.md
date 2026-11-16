---
sidebar_position: 6
---

# Async operations

An async operation has a lifecycle. It starts idle, becomes pending, and ends in success or error. It may also be cancelled.

`AsyncOperation` keeps that lifecycle in one place. This guide assumes `AsyncOperation` and `State` are imported from `@denshya/reactive`.

## Run one operation

Pass the task factory to the constructor.

```ts
type Issue = { id: number; title: string }

async function saveIssue(id: number, signal: AbortSignal): Promise<Issue> {
  const response = await fetch(`/api/issues/${id}`, {
    method: "PUT",
    signal,
  })

  return response.json()
}

const save = new AsyncOperation<Issue>(signal => saveIssue(1, signal))
const issue = await save.run()
```

The factory receives an `AbortSignal`. Pass it to `fetch` or any API that supports cancellation.

`run` also accepts a factory. It overrides the constructor factory for that run.

```ts
const issue = await save.run(signal => saveIssue(2, signal))
```

An `AsyncOperation` exposes three sources:

- `status`: `idle`, `pending`, `success` or `error`
- `data`: the result of the current or last completed run
- `error`: the last failure

There are no separate `pending`, `success` or `failure` states. `status` is the source for all of them.

## Every run starts fresh

`run` clears `data` and `error` before it starts. It sets `status` to `pending`.

```ts
await save.run()

const issue = save.data.get()
```

A new run also replaces the active run.

```ts
const first = save.run(signal => saveIssue(1, signal))
const second = save.run(signal => saveIssue(2, signal))

// `first` rejects with an OperationCancelledError.
```

After a run settles, the operation is disposed. Create a new operation for another request.

## Derive UI values

Use `status.is(...)` when you need a boolean.

```ts
const saving = save.status.is("pending")
```

Use `status.remap(...)` when you need a label or view value.

```ts
const label = save.status.remap({
  idle: "Save",
  pending: "Saving…",
  success: "Saved",
  error: "Retry",
})
```

## Read the result

```ts
const issue = save.data.get()
const error = save.error.get()
```

`data` is cleared at the start of every run. A failed run leaves `data` undefined and stores the failure in `error`.

## Cancel a run

Cancellation takes an `Error`.

```ts
save.cancel(new Error("User left the page"))
```

The active promise rejects with that reason. `status` returns to `idle`. `error` is cleared.

## Dispose

`run` disposes the operation in `finally` after it settles. You can just await it.

```ts
const operation = new AsyncOperation<Issue>(signal => saveIssue(1, signal))
const issue = await operation.run()
```

`AsyncOperation` implements `Disposable`, so `using` ties the operation to a scope.

```ts
async function saveOnce(): Promise<Issue> {
  using operation = new AsyncOperation<Issue>(signal => saveIssue(1, signal))

  return operation.run()
}
```

`dispose` is synchronous and idempotent. It cancels the active run and prevents future runs. There is no `Symbol.asyncDispose`; disposal is synchronous.

An operation is single-use. Create a new operation for another request.

## Rules of thumb

- Create one `AsyncOperation` per user action.
- Pass the task factory to the constructor when it is stable.
- Pass a factory to `run` when it changes per call.
- `run` disposes itself, so a normal call needs no cleanup.
- Use `using` when a scope should own the operation.
- Use `status.is(...)` instead of storing duplicate booleans.
- Use `status.remap(...)` for labels and view values.
- Pass the provided signal to the underlying request.
- Call `cancel` with an `Error`.
