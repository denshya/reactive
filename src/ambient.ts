import type { ClosureCaptor } from "./signal/ClosureSignal"
import type { ObservableOptions, Unsubscribe } from "./types"

/** A source that can be held by a `Lifespace` and replayed on resume. */
export interface LifespaceSource<T> {
  /** Current value. Required only when `replay` is enabled. */
  get?(): T
  subscribe(listener: (value: T) => void, options?: { readonly signal?: AbortSignal }): Unsubscribe
}

export interface HoldOptions {
  /** Calls the listener with the current source value after a resume. */
  replay?: boolean
  /** Hard owner for the underlying subscription. Defaults to the space owner. */
  signal?: AbortSignal
}

/** The part of `Lifespace` that ambient registration needs. */
export interface LifespaceLike {
  hold<T>(source: LifespaceSource<T>, listener: (value: T) => void, options?: HoldOptions): Unsubscribe
  /** @internal */
  addCaptor(captor: ClosureCaptor): Unsubscribe
}

const spaces: LifespaceLike[] = []
let suppression = 0

/** @internal */
export function currentLifespace(): LifespaceLike | undefined {
  if (suppression > 0) return undefined
  return spaces.at(-1)
}

/**
 * Runs `run` without registering new work with the ambient `Lifespace`.
 * @internal
 */
export function withoutLifespace<T>(run: () => T): T {
  suppression++
  try {
    return run()
  } finally {
    suppression--
  }
}

/** Registers `source` with the ambient space, or returns `undefined`. @internal */
export function holdAmbient<T>(
  source: LifespaceSource<T>,
  listener: (value: T) => void,
  options: ObservableOptions | undefined,
  replay: boolean,
): Unsubscribe | undefined {
  const space = currentLifespace()
  if (space == null || options?.revivable === false) return undefined
  return space.hold(source, listener, { replay, signal: options?.signal })
}

/** @internal */
export function delegateLifespace(space: LifespaceLike): Disposable {
  spaces.push(space)
  let disposed = false

  return {
    [Symbol.dispose]() {
      if (disposed) return
      disposed = true

      const index = spaces.lastIndexOf(space)
      if (index !== -1) spaces.splice(index, 1)
    }
  }
}
