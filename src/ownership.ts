import type { Unsubscribe } from "./types"

/** Anything that can hard-abort the work owned by an `Ownership`. */
export interface Owner { readonly signal: AbortSignal }

/** A cleanup accepted by `Ownership.add`. */
export type OwnershipRelease = Unsubscribe | Disposable | (() => void)

/** Owners are kept as given: `signal` is read only when work registers, so a lazy owner allocates nothing until then. */
const owners: Owner[] = []

/** Sets the ambient subscription owner for the current synchronous scope. */
export function ownedBy(owner: Owner): Disposable {
  return delegateOwner(owner)
}

/** Returns the ambient subscription owner for the current synchronous scope. */
export function currentOwnerSignal(): AbortSignal | undefined {
  return owners.at(-1)?.signal
}

/** @internal */
export function delegateOwner(owner: Owner): Disposable {
  owners.push(owner)
  let disposed = false

  return {
    [Symbol.dispose]() {
      if (disposed) return
      disposed = true

      const index = owners.lastIndexOf(owner)
      if (index !== -1) owners.splice(index, 1)
    }
  }
}

/**
 * Hard lifetime. Aborts once and never revives.
 *
 * A child ownership aborts with its parent. Delegation only installs the
 * ambient owner for a synchronous scope; it does not abort anything.
 */
export class Ownership implements Disposable {
  readonly #controller = new AbortController
  #releaseParent?: () => void
  #disposed = false

  constructor(parent?: Owner) {
    if (parent == null) return

    const signal = parent.signal
    if (signal.aborted) {
      this.#disposed = true
      this.#controller.abort(signal.reason)
      return
    }

    const onAbort = () => this.dispose(signal.reason)
    signal.addEventListener("abort", onAbort, { once: true })
    this.#releaseParent = () => signal.removeEventListener("abort", onAbort)
  }

  get signal(): AbortSignal { return this.#controller.signal }

  /** The ambient owner, or this ownership when no delegate is active. */
  get current(): AbortSignal { return currentOwnerSignal() ?? this.signal }

  /**
   * Installs an ambient owner for a synchronous scope. `owner.signal` is read
   * when work registers with the owner, not when it is delegated.
   */
  delegate(owner?: Owner): Disposable {
    return delegateOwner(owner ?? this)
  }

  /**
   * Releases `disposable` when this ownership aborts. Runs immediately when
   * the ownership is already aborted.
   */
  add(disposable: OwnershipRelease): void {
    const signal = this.signal
    if (signal.aborted) {
      release(disposable)
      return
    }

    signal.addEventListener("abort", () => release(disposable), { once: true })
  }

  dispose(reason?: unknown): void {
    if (this.#disposed) return
    this.#disposed = true

    this.#releaseParent?.()
    this.#releaseParent = undefined
    this.#controller.abort(reason)
  }

  [Symbol.dispose](): void { this.dispose() }
}

function release(disposable: OwnershipRelease): void {
  if (disposable instanceof Function) {
    disposable()
    return
  }

  if ("unsubscribe" in disposable) {
    disposable.unsubscribe()
    return
  }

  disposable[Symbol.dispose]()
}
