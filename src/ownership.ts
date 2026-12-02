/** Anything that can abort the subscriptions delegated to it. */
export interface Owner { readonly signal: AbortSignal }

/** Owners are kept as given: `signal` is read only when work registers, so a lazy owner allocates nothing until then. */
const owners: Owner[] = []

/**
 * Ambient subscription owner. With nothing delegated, subscriptions have no
 * owner and live until they are unsubscribed.
 */
export class Ownership {
  /** The delegated owner's signal, or `undefined` when no delegate is active. */
  get current(): AbortSignal | undefined { return owners.at(-1)?.signal }

  /**
   * Installs an ambient owner for a synchronous scope. `owner.signal` is read
   * when work registers with the owner, not when it is delegated.
   */
  delegate(owner: Owner): Disposable {
    owners.push(owner)
    return release
  }
}

/** Shared by every delegation: `using` disposes in reverse order, so the top is always the caller's owner. */
const release: Disposable = { [Symbol.dispose]: () => void owners.pop() }
