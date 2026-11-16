---
sidebar_position: 6
---

# Async operations

An async operation has a lifecycle. It starts idle, becomes pending, and ends in success or error. It may also be cancelled.

`AsyncOperation` keeps that lifecycle in one place. This guide assumes `AsyncOperation` and `State` are imported from `@denshya/reactive`.

## Run one operation

```ts
type Issue = { id: number; title: string }

async function saveIssue(id: number, signal: AbortSignal): Promise<Issue> {
  const response = await fetch(`/api/issues/${id}`, {
    method: "PUT",
    signal,
  })

  return response.json()
}

const save = new AsyncOperation<Issue>()
const issue = await save.run(signal => saveIssue(1, signal))
```

`run` receives an `AbortSignal`. Pass it to `fetch` or any API that supports cancellation.

An `AsyncOperation` exposes three sources:

- `status`: `idle`, `pending`, `success` or `error`
- `data`: the last successful result
- `error`: the last failure

There are no separate `pending`, `success` or `failure` states. `status` is the source for all of them.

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

`data` keeps the last successful result. A failed run does not clear it by default. Pass `keepData: false` when a failure should clear the old result.

```ts
await save.run(signal => saveIssue(1, signal), { keepData: false })
```

## Cancel a run

Cancellation takes an `Error`.

```ts
save.cancel(new Error("User left the page"))
```

The active promise rejects with that reason. `status` returns to `idle`. `data` is kept. `error` is cleared.

## Replace or join a run

By default, a new run replaces the active one.

```ts
const first = save.run(signal => saveIssue(1, signal))
const second = save.run(signal => saveIssue(2, signal))

// `first` rejects with an OperationCancelledError.
```

Pass `replace: false` to join the active run instead.

```ts
const first = save.run(signal => saveIssue(1, signal))
const second = save.run(signal => saveIssue(2, signal), { replace: false })

// `second` is the same promise as `first`.
```

## Dispose

`dispose` is synchronous and idempotent. It cancels the active run and prevents future runs. It does not clear `data` or `error`.

```ts
async function saveOnce(): Promise<Issue> {
  using operation = new AsyncOperation<Issue>()

  return operation.run(signal => saveIssue(1, signal))
}
```

The operation disposes at the end of the function. If you attach it to a longer-lived owner, call `dispose` when that owner ends.

There is no `Symbol.asyncDispose`. There is no asynchronous resource to release.

## Rules of thumb

- Use one `AsyncOperation` per user action.
- Use `status.is(...)` instead of storing duplicate booleans.
- Use `status.remap(...)` for labels and view values.
- Pass the provided signal to the underlying request.
- Call `cancel` with an `Error`.
- Dispose the operation when its owner ends.
