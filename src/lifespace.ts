import { delegateLifespace, withoutLifespace, type HoldOptions, type LifespaceSource } from "./ambient"
import { Ownership, type Owner } from "./ownership"
import { ClosureCaptor } from "./signal/ClosureSignal"
import { State } from "./state/State"
import type { Unsubscribe } from "./types"

export type { HoldOptions, LifespaceSource } from "./ambient"

interface LifespaceRegistration {
  attach(replay: boolean): void
  detach(): void
}

const NO_SUBSCRIPTION: Unsubscribe = { unsubscribe() { } }

/**
 * Soft lifetime. Suspends and resumes the work registered inside it.
 *
 * A space is hard-owned by an `Ownership`. Suspending never aborts the owner;
 * disposing releases every registration permanently.
 */
export class Lifespace implements Disposable {
  readonly active: State<boolean>

  readonly #ownership: Ownership
  readonly #registrations = new Set<LifespaceRegistration>()
  readonly #captors = new Set<ClosureCaptor>()
  #active: boolean
  #disposed = false

  constructor(active: State<boolean> | boolean = true, owner?: Owner) {
    this.active = active instanceof State ? active : new State(active)
    this.#active = this.active.get()
    this.#ownership = new Ownership(owner)

    if (this.#ownership.signal.aborted) {
      this.#disposed = true
      return
    }

    this.#ownership.signal.addEventListener("abort", () => this.dispose(), { once: true })
    withoutLifespace(() => this.active.subscribe(value => this.apply(value), { signal: this.#ownership.signal }))
  }

  get signal(): AbortSignal { return this.#ownership.signal }

  /** Registers a source and listener that follow the space activity. */
  hold<T>(source: LifespaceSource<T>, listener: (value: T) => void, options: HoldOptions = {}): Unsubscribe {
    if (this.#disposed) return NO_SUBSCRIPTION

    const replay = options.replay ?? false
    let subscription: Unsubscribe | null = null

    const registration: LifespaceRegistration = {
      attach: (replayNow) => {
        if (subscription != null) return

        const signal = options.signal ?? this.#ownership.signal
        if (signal.aborted) return

        subscription = withoutLifespace(() => source.subscribe(listener, { signal }))
        if (replayNow && replay && source.get != null) listener(source.get())
      },
      detach: () => {
        subscription?.unsubscribe()
        subscription = null
      }
    }

    this.#registrations.add(registration)
    if (this.#active) registration.attach(false)

    return {
      unsubscribe: () => {
        if (this.#registrations.delete(registration) === false) return
        registration.detach()
      }
    }
  }

  suspend(): void {
    if (this.#disposed) return
    this.active.set(false)
  }

  resume(): void {
    if (this.#disposed) return
    this.active.set(true)
  }

  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true

    for (const captor of this.#captors) ClosureCaptor.dispose(captor)
    this.#captors.clear()

    for (const registration of this.#registrations) registration.detach()
    this.#registrations.clear()

    this.#ownership.dispose()
  }

  [Symbol.dispose](): void { this.dispose() }

  /** Installs a space as the ambient `Lifespace` for a synchronous scope. */
  delegate(space: Lifespace = this): Disposable {
    return delegateLifespace(space)
  }

  /** @internal */
  addCaptor(captor: ClosureCaptor): Unsubscribe {
    if (this.#disposed) {
      ClosureCaptor.dispose(captor)
      return NO_SUBSCRIPTION
    }

    this.#captors.add(captor)
    if (this.#active === false) ClosureCaptor.dispose(captor)

    return {
      unsubscribe: () => {
        if (this.#captors.delete(captor) === false) return
        ClosureCaptor.dispose(captor)
      }
    }
  }

  private apply(active: boolean): void {
    if (this.#disposed || active === this.#active) return
    this.#active = active

    if (active) {
      for (const registration of this.#registrations) registration.attach(true)
      for (const captor of this.#captors) captor.capture()
      return
    }

    for (const captor of this.#captors) ClosureCaptor.dispose(captor)
    for (const registration of this.#registrations) registration.detach()
  }
}
