let currentOwner: AbortSignal | undefined

/** Sets the ambient subscription owner for the current synchronous scope. */
export function ownedBy(owner: { readonly signal: AbortSignal }): Disposable {
  const previous = currentOwner
  currentOwner = owner.signal
  let disposed = false

  return {
    [Symbol.dispose]() {
      if (disposed) return
      disposed = true
      currentOwner = previous
    }
  }
}

/** Returns the ambient subscription owner, if any. */
export function currentOwnerSignal(): AbortSignal | undefined {
  return currentOwner
}
