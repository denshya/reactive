---
sidebar_position: 3
---

# Framework Recipes

The library is framework agnostic and ships no adapters. Every primitive exposes `get()` and `subscribe()`, which is enough to connect any rendering model.

These recipes are starting points, not official packages.

## React

`useSyncExternalStore` is the direct bridge.

```tsx title="useReactive.ts"
import { useCallback, useSyncExternalStore } from "react"

type Readable<T> = {
  get(): T
  subscribe(listener: (value: T) => void): { unsubscribe(): void }
}

export function useReactive<T>(source: Readable<T>): T {
  const subscribe = useCallback((onChange: () => void) => {
    const subscription = source.subscribe(onChange)
    return () => subscription.unsubscribe()
  }, [source])

  return useSyncExternalStore(
    subscribe,
    () => source.get(),
    () => source.get()
  )
}
```

```tsx title="Counter.tsx"
import { State } from "@denshya/reactive"
import { useReactive } from "./useReactive"

const count = new State(0)

export function Counter() {
  const value = useReactive(count)

  return <button onClick={() => count.set(current => current + 1)}>{value}</button>
}
```

### Select a slice

Derive a state per component so unrelated changes do not re-render it:

```tsx
import { useState } from "react"
import type { State } from "@denshya/reactive"
import { useReactive } from "./useReactive"

export function useSelect<T, U>(source: State<T>, selector: (value: T) => U): U {
  const [derived] = useState(() => source.to(selector))
  return useReactive(derived)
}
```

The derived state attaches to its source while the component is mounted and detaches when the last subscriber leaves.

> [!NOTE]
> `useSyncExternalStore` compares snapshots by reference. A selector that returns a new object on every call causes a render loop. Return a primitive, or keep the derived object stable.

## Vue

Wrap a state in a `shallowRef` and write through the subscription:

```ts
import { onScopeDispose, shallowRef } from "vue"
import type { State } from "@denshya/reactive"

export function useReactive<T>(state: State<T>) {
  const value = shallowRef(state.get())
  const subscription = state.subscribe(next => {
    value.value = next
  })

  onScopeDispose(() => subscription.unsubscribe())

  return value
}
```

## Svelte

Svelte stores need `subscribe(run)` to return an unsubscribe function and to call `run` once with the current value:

```ts
import type { State } from "@denshya/reactive"

export function toStore<T>(state: State<T>) {
  return {
    subscribe(run: (value: T) => void) {
      run(state.get())
      const subscription = state.subscribe(run)
      return () => subscription.unsubscribe()
    }
  }
}
```

```svelte
<script lang="ts">
  import { toStore } from "./toStore"
  const count = toStore(counter)
</script>

<button on:click={() => counter.set(value => value + 1)}>
  {$count}
</button>
```

## Plain DOM

No framework at all:

```ts
const output = document.querySelector("output")!

const render = () => {
  output.textContent = String(count.get())
}

render()
count.subscribe(render)
```

## Server rendering

State works on the server. Read values with `get()` during render, serialize them, then hydrate on the client with `State.from` or the container parsers.

```ts
const html = renderToString(count.get())
const payload = JSON.stringify({ count: count.get() })
```

The library has no global registry and no DOM dependency, so creating states per request is safe.
