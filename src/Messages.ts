import { Batcher } from "./Batch"
import { CallbackList, type CallbackSlot } from "./CallbackList"
import { ObservableOptions, Unsubscribe } from "./types"

/** Releases on abort and returns a detach function for manual cleanup. @internal */
export function releaseOnAbort(signal: AbortSignal, release: () => void): () => void {
  if (signal.aborted) {
    release()
    return () => { }
  }

  signal.addEventListener("abort", release, { once: true })
  return () => signal.removeEventListener("abort", release)
}

const NO_SUBSCRIPTION: Unsubscribe = { unsubscribe() { } }

class MessageSubscription implements CallbackSlot, Unsubscribe {
  index = 0
  active = true
  private detachAbort?: () => void

  constructor(private readonly messager: Messager<any>) { }

  listenTo(signal: AbortSignal): void {
    this.detachAbort = releaseOnAbort(signal, () => this.unsubscribe())
  }

  unsubscribe(): void {
    this.detachAbort?.()
    this.detachAbort = undefined
    this.messager.release(this)
  }
}

export class Messager<T> {
  private readonly callbacks = new CallbackList<T>()

  private pending = false
  private declare pendingValue: T

  /**
   * Runs when the last subscriber leaves. Derived states (like `State.to` forks)
   * use it to detach from their source instead of staying subscribed forever.
   * @internal
   */
  onEmpty?: () => void
  /** @internal */
  onActive?: () => void
  #version = 0
  /** @internal */
  get version(): number { return this.#version }
  /** @internal */
  bump(): void { this.#version++ }

  private static flush<T>(messager: Messager<T>): void {
    messager.pending = false
    messager.callbacks.dispatch(messager.pendingValue)
  }

  dispatch(value: T): void {
    this.#version++
    if (Batcher.isBatching() === false) {
      this.callbacks.dispatch(value)
      return
    }

    this.pendingValue = value
    if (this.pending) return

    this.pending = true
    Batcher.enqueue(this, Messager.flush)
  }

  subscribe(next: (value: T) => void, options?: ObservableOptions): Unsubscribe {
    const signal = options?.signal
    // An already aborted signal can never fire, so such a subscription would never
    // be released by it. Subscribe to nothing instead of leaking the callback.
    if (signal != null && signal.aborted) return NO_SUBSCRIPTION

    // No FinalizationRegistry here: it would only fire once this messager is already
    // garbage, while taxing every subscription with a registration and every mass
    // disposal with a GC-time callback storm. Subscriptions die with their source.
    const subscription = new MessageSubscription(this)
    if (this.callbacks.size === 0) this.onActive?.()
    this.callbacks.add(next, subscription)
    if (signal != null) subscription.listenTo(signal)

    return subscription
  }

  /** @internal */
  release(slot: CallbackSlot): void {
    if (this.callbacks.remove(slot) && this.callbacks.size === 0) this.onEmpty?.()
  }

  protected toJSON(): void { }
}

/**
 * Shorthand for `Messager<void>`. You can use it for better semantics.
 */
export class Notifier extends Messager<void> { }
