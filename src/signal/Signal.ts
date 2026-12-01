import { RefReadonly } from "@/ValueReference"

import { holdAmbient } from "../ambient"
import { Ownership } from "../ownership"

import { ClosureCaptor, ClosureParticipant } from "./ClosureSignal"

import { Batcher, type BatchScheduler } from "../Batch"
import { ObservableGetter, ReactiveSource } from "../Flow"
import { Messager, releaseOnAbort } from "../Messages"
import { Observable, ObservableOptions, Subscriptable, Unsubscribe } from "../types"
import { isObservableGetter, isObservableLike } from "../utils"


/** Normalizes the unsubscribe shapes used by third-party observables. */
function asUnsubscribe(subscription: unknown): Unsubscribe {
  if (subscription instanceof Function) return { unsubscribe: subscription as () => void }
  if (subscription instanceof Object && "unsubscribe" in subscription) return subscription as Unsubscribe

  return { unsubscribe: () => { } }
}


class Derivation<T> {
  link: Unsubscribe | null = null
  seen: number

  constructor(
    private readonly source: Signal<any>,
    readonly pull: () => T,
    private readonly attach: () => Unsubscribe,
  ) {
    this.seen = source.version
  }

  get stale(): boolean { return this.link === null && this.seen !== this.source.version }

  synced(): void { this.seen = this.source.version }

  connect(): void { this.link = this.attach() }

  disconnect(): void {
    this.link?.unsubscribe()
    this.link = null
    this.seen = this.source.version
  }
}

export class Signal<T> implements RefReadonly<T>, Observable<T>, Subscriptable<T> {
  private static installedOwnership: Ownership | null = null

  /** Hard lifetime root. Shared by every signal subclass. */
  static get ownership(): Ownership {
    return Signal.installedOwnership ??= new Ownership
  }
  static set ownership(value: Ownership) {
    Signal.installedOwnership = value
  }

  protected closureParticipant: ClosureParticipant | null = null
  protected messager: Messager<T> = new Messager<T>
  protected value: T

  private derivation: Derivation<T> | null = null

  /** @internal */
  get version(): number {
    if (this.derivation !== null) this.refresh()
    return this.messager.version
  }

  /** @internal */
  deriveFrom(source: Signal<any>, pull: () => T, attach: () => Unsubscribe): void {
    const derivation = this.derivation = new Derivation(source, pull, attach)
    this.messager.onActive = () => {
      this.refresh()
      derivation.connect()
    }
    this.messager.onEmpty = () => derivation.disconnect()
  }

  private refresh(): void {
    const derivation = this.derivation
    if (derivation === null || derivation.stale === false) return
    this.value = derivation.pull()
    derivation.synced()
    this.messager.bump()
  }

  /** Retrieves current `value` without side-effects. Alias to `get`. */
  get current(): T {
    if (this.derivation !== null) this.refresh()
    return this.value
  }

  constructor(initialValue: T) { this.value = initialValue }

  /** 
   * Besides returning `value`, sends itself to the capturing closure signal
   * to act as if `Signal` is directly subscribed.
   * 
   * @example
   * const state1 = new Signal(123)
   * const state2 = new Signal(456)
   * const state3 = Signal.capture(() => state1.use() + state2.use())
   * */
  use(): T {
    if (ClosureCaptor.getCurrent() !== undefined) (this.closureParticipant ??= new ClosureParticipant).attach()
    if (this.derivation !== null) this.refresh()
    return this.value
  }

  /** Retrieves current `value` without side-effects. */
  get(): T {
    if (this.derivation !== null) this.refresh()
    return this.value
  }
  /** Sets given `newValue` or transforms current version of `value`, propagates updates to subscribers. */
  set<U extends T>(newValue: U | ((current: T) => T)): void {
    const value = newValue instanceof Function ? newValue(this.get()) : newValue

    this.value = value
    this.messager.dispatch(value)
    this.closureParticipant?.dispatch()
  }

  /** Invokes `callback` when `observable` updates. */
  subscribe(callback: (value: T) => void, options?: ObservableOptions): Unsubscribe {
    return holdAmbient(this, callback, options, true)
      ?? this.messager.subscribe(callback, { signal: options?.signal ?? Signal.ownership.current })
  }
  [Symbol.subscribe](next: (value: T) => void, options?: ObservableOptions | { readonly signal: AbortSignal }): Unsubscribe {
    return this.subscribe(next, options)
  }

  // Registers a callback that runs when the last observer unsubscribes.
  // Derived signals use it to detach from their source.
  /** @internal */
  setOnEmpty(callback: () => void): void { this.messager.onEmpty = callback }

  protected toJSON(): T { return this.get() }
  protected valueOf(): T { return this.get() }
}


export namespace Signal {
  /** Invokes `callback` when `observable` updates. */
  export function subscribe<T>(observable: ReactiveSource<T> | Observable<T> | Subscriptable<T>, callback: (value: T) => void, options?: ObservableOptions): Unsubscribe
  export function subscribe(value: unknown, callback: (value: any) => void, options?: ObservableOptions): Unsubscribe {
    if (value == null || value instanceof Object === false || isObservableLike(value) === false) {
      return { unsubscribe: () => { } }
    }

    const signal = options?.signal ?? Signal.ownership.current
    // An already aborted signal would never release the subscription.
    if (signal?.aborted) return { unsubscribe: () => { } }

    type Subscribe = (callback: (value: any) => void, options?: ObservableOptions) => unknown
    const subscribeOptions = signal == null ? undefined : { signal }
    const subscription = "subscribe" in value
      ? (value.subscribe as Subscribe)(callback, subscribeOptions)
      : (value[Symbol.subscribe] as Subscribe)(callback, subscribeOptions)
    const inner = asUnsubscribe(subscription)

    let active = true
    let detachAbort: (() => void) | undefined
    const unsubscribe: Unsubscribe = {
      unsubscribe() {
        if (active === false) return
        active = false
        detachAbort?.()
        detachAbort = undefined
        inner.unsubscribe()
      }
    }

    if (signal != null) detachAbort = releaseOnAbort(signal, () => unsubscribe.unsubscribe())
    return unsubscribe
  }

  /**
   * Merges notifications via `subscribe` into one.
   *
   * @example
   * // Logs only once => "Hello Jane Roe"
   * State.combine([first, last], (first, last) => console.log("Hello " + first + " " + last))
   * 
   * ```ts
   * State.batch(() => {
   *   first.set("Jane")
   *   last.set("Roe")
   * })
   *
   * await State.batch(() => {
   *   first.set("Janet")
   * }, queueMicrotask)
   * ```
   */
  export function batch<T>(closure: () => T): T
  export function batch<T>(closure: () => T, scheduler: BatchScheduler): Promise<T>
  export function batch<T>(closure: () => T, scheduler?: BatchScheduler): T | Promise<T> {
    return scheduler == null ? Batcher.batch(closure) : Batcher.batch(closure, scheduler)
  }

  /**
 * Allows using plain observables within capturing closure.
 * 
 * @example
 * 
 * const observable1 = new Observable
 * const signal2 = new Signal
 * 
 * Signal.capture(() => signal2.use() + Signal.use(observable1))
 */
  export function use<T>(value: T | Signal<T> | ObservableGetter<T>): T {
    if (value instanceof Signal) return value.use()
    if (isObservableGetter(value)) {
      const anonymousParticipant = new ClosureParticipant
      anonymousParticipant.attach()

      if ("subscribe" in value) value.subscribe(() => anonymousParticipant.dispatch())
      else if (Symbol.subscribe in value) value[Symbol.subscribe](() => anonymousParticipant.dispatch())

      return value.get()
    }

    return value
  }

  /** Unwraps reactivity source. @returns current value of `value`. */
  export function get<T>(value: ReactiveSource<T>): T {
    if (value instanceof Function) return value()
    if (value instanceof Object) {
      if ("get" in value) return value.get()
      if ("current" in value) return value.current
    }

    return value
  }

  /** 
   * Disables *propagation* until the lock is disposed.
   * 
   * @example
   * state1.sets(state2)
   * state1.subscribe(value => {
   *   if (value === 1) {
   *     using lock = Signal.lock(state2) // or Signal.lock([state2])
   *   }
   * 
   *   state3.set(value)
   * })
   * 
   * state2.subscribe(console.log)
   * state3.subscribe(console.log)
   * 
   * state1.set(2) // Both `state2` and `state3` call `console.log`.
   * state1.set(1) // Only `state3` calls `console.log`.
   */
  // export function lock(signal: Signal<unknown>): Disposable
  // export function lock(signals: Signal<unknown>[]): Disposable
  // export function lock(signals: Signal<unknown> | Signal<unknown>[]): Disposable {
  //   if (signals instanceof Array) {
  //     signals.forEach(signal => signal.messager.locked = true)
  //   } else {
  //     signals.messager.locked = true
  //   }

  //   return {
  //     [Symbol.dispose]: () => {
  //       if (signals instanceof Array) {
  //         signals.forEach(signal => signal.messager.locked = false)
  //       } else {
  //         signals.messager.locked = false
  //       }
  //     }
  //   }
  // }
}
