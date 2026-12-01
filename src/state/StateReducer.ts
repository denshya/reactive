import { currentLifespace, type LifespaceSource } from "@/ambient"
import { Messager } from "@/Messages"
import { Signal } from "@/signal/Signal"
import { AccessorGet, Observable, ObservableOptions, Subscriptable, Unsubscribe } from "@/types"

import { State } from "./State"


/** Pure transition from the current state and one action to the next state. */
export type StateReducerFunction<S, A> = (state: S, action: A) => S

export interface StateReducerOptions<S> {
  /**
   * Decides whether two states are the same. Equal transitions do not notify
   * state subscribers. Defaults to `Object.is`.
   */
  equals?: (previous: S, next: S) => boolean
}


const strictEquals = <T>(previous: T, next: T): boolean => Object.is(previous, next)

/**
 * Action-driven state. Owns one value and changes it only by folding an action
 * through `reduce`.
 *
 * `State` is a value you assign. `StateReducer` is a value you transition:
 * there is no public `set`, so every change has an action behind it. Transitions
 * that return an equal state do not notify subscribers, but every dispatched
 * action still reaches `onAction` listeners.
 *
 * @example
 * ```ts
 * type Action = { type: "increment" } | { type: "reset" }
 *
 * const counter = new StateReducer<number, Action>((state, action) => {
 *   if (action.type === "increment") return state + 1
 *   return 0
 * }, 0)
 *
 * counter.dispatch({ type: "increment" })
 * counter.get() // 1
 * ```
 */
export class StateReducer<S, A = void> implements AccessorGet<S>, Observable<S>, Subscriptable<S> {
  readonly reduce: StateReducerFunction<S, A>

  private readonly state: State<S>
  private readonly actions: Messager<A> = new Messager<A>()
  private readonly equals: (previous: S, next: S) => boolean
  private readonly readonlyAccessor: AccessorGet<S> & Subscriptable<S>

  constructor(reduce: StateReducerFunction<S, A>, initial: S, options: StateReducerOptions<S> = {}) {
    this.reduce = reduce
    this.state = new State(initial)
    this.equals = options.equals ?? strictEquals
    this.readonlyAccessor = {
      get: () => this.get(),
      subscribe: listener => this.subscribe(listener)
    }
  }

  /** Retrieves the current state without side effects. */
  get(): S { return this.state.get() }
  /** Retrieves the current state without side effects. Alias to `get`. */
  get current(): S { return this.get() }

  /**
   * Applies `action` through `reduce` and returns the state produced by the
   * reducer. Notifies state subscribers only when the state changed, and action
   * listeners on every call. Inside `State.batch` the resulting notifications
   * collapse into one.
   */
  dispatch(action: A): S {
    const previous = this.state.get()
    const next = this.reduce(previous, action)

    if (this.equals(previous, next) === false) this.state.set(next)
    this.actions.dispatch(action)

    return next
  }

  /**
   * Observes every dispatched action, including actions that left the state
   * equal. The listener runs after the state has been updated.
   */
  onAction(listener: (action: A) => void, options?: ObservableOptions): Unsubscribe {
    const space = currentLifespace()
    if (space != null && options?.revivable !== false) {
      const source: LifespaceSource<A> = {
        subscribe: (next, sourceOptions) => this.actions.subscribe(next, { signal: sourceOptions?.signal })
      }

      return space.hold(source, listener, { replay: false, signal: options?.signal })
    }

    return this.actions.subscribe(listener, { signal: options?.signal ?? Signal.ownership.current })
  }

  /**
   * Creates a derived state from the current state, same as `State.to`.
   * The derivation detaches from this reducer when its last observer leaves.
   */
  to<U>(predicate: (state: S) => U): State<U> {
    return this.state.to(predicate)
  }

  subscribe(listener: (value: S) => void, options?: ObservableOptions): Unsubscribe {
    return this.state.subscribe(listener, options)
  }
  [Symbol.subscribe](listener: (value: S) => void, options?: ObservableOptions): Unsubscribe {
    return this.subscribe(listener, options)
  }

  /** Read-only view for consumers that must not dispatch. */
  get readonly(): AccessorGet<S> & Subscriptable<S> { return this.readonlyAccessor }

  toJSON(): S { return this.get() }
}

export namespace StateReducer {
  /**
   * Handler map for actions discriminated by a string `type` field, in the shape
   * of a Redux Toolkit slice reducer without Immer. Actions with an unknown
   * `type` leave the state unchanged.
   *
   * @example
   * ```ts
   * type CounterAction =
   *   | { type: "increment" }
   *   | { type: "add", amount: number }
   *
   * const counter = StateReducer.fromHandlers<number, CounterAction>(0, {
   *   increment: state => state + 1,
   *   add: (state, action) => state + action.amount
   * })
   * ```
   */
  export function fromHandlers<S, A extends { type: string }>(
    initial: S,
    handlers: StateReducerHandlerMap<S, A>,
    options?: StateReducerOptions<S>
  ): StateReducer<S, A> {
    return new StateReducer<S, A>((state, action) => {
      const handler = (handlers as unknown as Record<string, StateReducerFunction<S, A> | undefined>)[action.type]
      if (handler == null) return state

      return handler(state, action)
    }, initial, options)
  }

  /**
   * Reducer written as a mutation of a draft. The producer receives a shallow
   * copy of the current state, so top-level writes do not touch the previous
   * state. A producer can either change the draft or return the next state.
   *
   * Nested objects and arrays are shared with the previous state. Replace them
   * instead of changing them in place, or return a fully new state.
   *
   * @example
   * ```ts
   * type TodoAction = { type: "add", title: string } | { type: "clear" }
   *
   * const todos = StateReducer.fromProduce<string[], TodoAction>([], (draft, action) => {
   *   if (action.type === "add") draft.push(action.title)
   *   else draft.length = 0
   * })
   * ```
   */
  export function fromProduce<S, A>(
    initial: S,
    produce: StateReducerProducer<S, A>,
    options?: StateReducerOptions<S>
  ): StateReducer<S, A> {
    return new StateReducer<S, A>((state, action) => {
      const draft = shallowCopy(state)
      const result = produce(draft, action)

      return result === undefined ? draft : result
    }, initial, options)
  }
}

/** Copies only the top level of a plain object, array, map or set. */
function shallowCopy<T>(value: T): T {
  if (value instanceof Array) return [...value] as T
  if (value instanceof Map) return new Map(value) as T
  if (value instanceof Set) return new Set(value) as T
  if (value instanceof Object === false) return value

  return Object.assign(Object.create(Object.getPrototypeOf(value)), value)
}

/** Transition map for actions discriminated by a string `type` field. */
export type StateReducerHandlerMap<S, A extends { type: string }> = {
  [K in A["type"]]: (state: S, action: Extract<A, { type: K }>) => S
}

/**
 * Mutation-style transition. The producer can write to `draft`, return the next
 * state, or do both. `undefined` keeps the draft.
 */
export type StateReducerProducer<S, A> = (draft: S, action: A) => S | void
