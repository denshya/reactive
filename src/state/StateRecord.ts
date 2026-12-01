import { currentLifespace, holdAmbient, type LifespaceSource } from "@/ambient"
import { Messager } from "@/Messages"
import { Signal } from "@/signal/Signal"
import { AccessorGet, ObservableOptions, Subscriptable, Unsubscribe } from "@/types"

import { State } from "./State"


const fieldRegistry = Symbol.for("@denshya/reactive/StateRecord/fields")
const fieldCache = new WeakMap<Function, readonly PropertyKey[]>()

interface FieldMetadata {
  readonly key: PropertyKey
}

type FieldRegistry = Map<PropertyKey, FieldMetadata>

interface DecoratorContextLike {
  readonly kind: string
  readonly name: string | symbol
}

/** Plain snapshot of a record: every registered field, no methods. */
export type StateRecordSnapshot<T> = {
  [K in keyof T as K extends keyof StateRecord ? never : T[K] extends (...args: never[]) => unknown ? never : K]: T[K]
}

/** Observable access to one field. `set` writes through the record. */
export interface StateRecordField<T> {
  get(): T
  set(value: T | ((current: T) => T)): void
  subscribe(listener: (value: T) => void, options?: ObservableOptions): Unsubscribe
  readonly current: T
}

/** Per-field observable access to a record. */
export type StateRecordSelector<T> = {
  readonly [K in keyof T as K extends keyof StateRecord ? never : T[K] extends (...args: never[]) => unknown ? never : K]: StateRecordField<T[K]>
}

/** One call of an action method. */
export interface StateRecordAction {
  readonly name: string | symbol
  readonly args: readonly unknown[]
}

/** Either a partial snapshot or a reducer over the current snapshot. */
export type StateRecordPatch<T> = Partial<StateRecordSnapshot<T>> | ((state: StateRecordSnapshot<T>) => Partial<StateRecordSnapshot<T>>)


function isStandardContext(value: unknown): value is DecoratorContextLike {
  return value instanceof Object && "kind" in value && "name" in value
}

function registryOf(ctor: Function): FieldRegistry {
  let registry = (ctor as unknown as Record<PropertyKey, FieldRegistry | undefined>)[fieldRegistry]
  if (registry == null) {
    registry = new Map()
    Object.defineProperty(ctor, fieldRegistry, { value: registry, configurable: true })
  }
  return registry
}

function registerField(ctor: Function, key: PropertyKey): void {
  const registry = registryOf(ctor)
  if (registry.has(key)) return

  registry.set(key, { key })
  fieldCache.delete(ctor)
}

function fieldsOf(instance: object): readonly PropertyKey[] {
  const ctor = instance.constructor
  const cached = fieldCache.get(ctor)
  if (cached != null) return cached

  const chain: Function[] = []
  for (let current: Function | null = ctor; current != null && current !== Function.prototype; current = Object.getPrototypeOf(current)) {
    chain.push(current)
  }

  const keys: PropertyKey[] = []
  for (let index = chain.length - 1; index >= 0; index--) {
    const registry = (chain[index] as unknown as Record<PropertyKey, FieldRegistry | undefined>)[fieldRegistry]
    if (registry == null) continue

    for (const key of registry.keys()) {
      if (keys.includes(key) === false) keys.push(key)
    }
  }

  fieldCache.set(ctor, keys)
  return keys
}

function defineAccessor(record: StateRecord, key: PropertyKey): void {
  Object.defineProperty(record, key, {
    configurable: true,
    enumerable: true,
    get(this: StateRecord): unknown { return this.readField(key) },
    set(this: StateRecord, value: unknown): void { this.writeField(key, value) }
  })
}

function localAccessor<T>(
  _target: ClassAccessorDecoratorTarget<StateRecord, T>,
  context: ClassAccessorDecoratorContext<StateRecord, T>
): ClassAccessorDecoratorResult<StateRecord, T> {
  const key = context.name

  context.addInitializer(function (this: StateRecord): void {
    registerField(this.constructor, key)
  })

  return {
    get(this: StateRecord): T { return this.readField(key) as T },
    set(this: StateRecord, value: T): void { this.writeField(key, value) },
    init(this: StateRecord, value: T): T {
      this.initField(key, value)
      return value
    }
  }
}

function localField<T>(
  _value: undefined,
  context: ClassFieldDecoratorContext<StateRecord, T>
): (initialValue: T) => T {
  const key = context.name

  context.addInitializer(function (this: StateRecord): void {
    const initial = (this as unknown as Record<PropertyKey, unknown>)[key]
    registerField(this.constructor, key)
    defineAccessor(this, key)
    this.initField(key, initial)
  })

  return initialValue => initialValue
}

function localLegacy(target: object, key: string | symbol): void {
  registerField(target.constructor, key)
  defineAccessor(target as StateRecord, key)
}

/**
 * A state container with colocated actions, in the shape of a Zustand store but
 * defined by a class.
 *
 * Fields carry state. Methods carry actions. `set` is the reducer surface:
 * it accepts a partial snapshot or a function from the current snapshot to the
 * next partial. `@StateRecord.action` wraps a method in one batch and reports it
 * through `onAction`.
 *
 * Unlike Zustand's `getState`, the snapshot contains only fields. Actions live
 * on the prototype, so they are never serialized and cannot be overwritten by
 * state.
 *
 * @example
 * ```ts
 * const { local, action } = StateRecord
 *
 * class Counter extends StateRecord {
 *   @local accessor count = 0
 *
 *   @action increment() {
 *     this.count++
 *     return this.count
 *   }
 * }
 *
 * const counter = new Counter()
 * counter.increment()
 * counter.get() // { count: 1 }
 * ```
 */
export class StateRecord {
  private readonly fieldStates: Map<PropertyKey, State<unknown>> = new Map()
  private readonly messager: Messager<StateRecordSnapshot<this>> = new Messager<StateRecordSnapshot<this>>()
  private readonly actionMessager: Messager<StateRecordAction> = new Messager<StateRecordAction>()
  private readonly fieldAccessors: Map<PropertyKey, StateRecordField<unknown>> = new Map()
  private selector: StateRecordSelector<this> | null = null

  /** Reads the whole record without notifying. */
  get(): StateRecordSnapshot<this> {
    const snapshot: Record<PropertyKey, unknown> = {}
    for (const key of fieldsOf(this)) snapshot[key] = this.fieldState(key).get()

    return snapshot as StateRecordSnapshot<this>
  }
  /** Reads the whole record without notifying. Alias to `get`. */
  get current(): StateRecordSnapshot<this> { return this.get() }

  /**
   * Reads the whole record and tracks every field in the current
   * `State.capture`, same as `Signal.use`.
   */
  use(): StateRecordSnapshot<this> {
    const snapshot: Record<PropertyKey, unknown> = {}
    for (const key of fieldsOf(this)) snapshot[key] = this.fieldState(key).use()

    return snapshot as StateRecordSnapshot<this>
  }

  /**
   * Creates a derived state from the snapshot. Tracks every field, so a change
   * to any field updates the result. Use `$` for a single field.
   */
  to<U>(predicate: (state: StateRecordSnapshot<this>) => U): State<U> {
    return State.capture(() => predicate(this.use()))
  }

  /**
   * Applies a partial snapshot or a reducer function, then notifies once.
   *
   * @example
   * ```ts
   * record.set({ count: 1 })
   * record.set(state => ({ count: state.count + 1 }))
   * ```
   */
  set(patch: StateRecordPatch<this>): void {
    const next = patch instanceof Function ? patch(this.get()) : patch

    State.batch(() => {
      for (const key of fieldsOf(this)) {
        if (Object.hasOwn(next, key) === false) continue
        this.writeField(key, (next as Record<PropertyKey, unknown>)[key])
      }
    })
  }

  /** Subscribes to any field change. The listener receives a plain snapshot. */
  subscribe(listener: (value: StateRecordSnapshot<this>) => void, options?: ObservableOptions): Unsubscribe {
    return holdAmbient(this, listener, options, true)
      ?? this.messager.subscribe(listener, { signal: options?.signal ?? Signal.ownership.current })
  }
  [Symbol.subscribe](listener: (value: StateRecordSnapshot<this>) => void, options?: ObservableOptions): Unsubscribe {
    return this.subscribe(listener, options)
  }

  /** Subscribes to action calls. Runs after the action body. */
  onAction(listener: (action: StateRecordAction) => void, options?: ObservableOptions): Unsubscribe {
    const space = currentLifespace()
    if (space != null && options?.revivable !== false) {
      const source: LifespaceSource<StateRecordAction> = {
        subscribe: (next, sourceOptions) => this.actionMessager.subscribe(next, { signal: sourceOptions?.signal })
      }

      return space.hold(source, listener, { replay: false, signal: options?.signal })
    }

    return this.actionMessager.subscribe(listener, { signal: options?.signal ?? Signal.ownership.current })
  }

  /** Per-field observable access, cached per key. */
  get $(): StateRecordSelector<this> {
    if (this.selector == null) {
      this.selector = new Proxy({} as StateRecordSelector<this>, {
        get: (_target, key) => this.fieldAccessor(key)
      })
    }

    return this.selector
  }

  /** Read-only view for consumers that must not call `set` or actions. */
  get readonly(): AccessorGet<StateRecordSnapshot<this>> & Subscriptable<StateRecordSnapshot<this>> {
    return { get: () => this.get(), subscribe: listener => this.subscribe(listener) }
  }

  toJSON(): StateRecordSnapshot<this> { return this.get() }

  /** @internal */
  readField(key: PropertyKey): unknown {
    return this.fieldState(key).use()
  }

  /** @internal */
  writeField(key: PropertyKey, value: unknown): void {
    const state = this.fieldState(key)
    if (Object.is(state.get(), value)) return

    state.set(value)
    this.messager.dispatch(this.get())
  }

  /** @internal */
  initField(key: PropertyKey, value: unknown): void {
    this.fieldState(key).set(value)
  }

  /** @internal */
  emitAction(action: StateRecordAction): void {
    this.actionMessager.dispatch(action)
  }

  /** @internal */
  fieldState(key: PropertyKey): State<unknown> {
    let state = this.fieldStates.get(key)
    if (state == null) {
      state = new State<unknown>(undefined)
      this.fieldStates.set(key, state)
    }

    return state
  }

  private fieldAccessor<T>(key: PropertyKey): StateRecordField<T> {
    let accessor = this.fieldAccessors.get(key) as StateRecordField<T> | undefined
    if (accessor == null) {
      const record = this
      accessor = {
        get: () => record.readField(key) as T,
        set: value => {
          const next = value instanceof Function ? value(record.readField(key) as T) : value
          record.writeField(key, next)
        },
        subscribe: (listener, options) => record.fieldState(key).subscribe(listener as (value: unknown) => void, options),
        get current(): T { return record.readField(key) as T }
      }
      this.fieldAccessors.set(key, accessor as StateRecordField<unknown>)
    }

    return accessor
  }

  /**
   * Creates a record of this class and hydrates it from a plain snapshot.
   * Registered fields that are absent from `data` keep their declared values.
   */
  static fromJSON<T extends StateRecord>(this: new () => T, data: Partial<StateRecordSnapshot<T>>): T {
    const record = new this()
    record.set(data)
    return record
  }
}

export namespace StateRecord {
  /**
   * Register a field on a record. Reads are plain values, writes notify the
   * record and the field. The field is part of the snapshot and survives
   * `toJSON` / `fromJSON`.
   *
   * Standard decorators accept both `@local accessor value = 0` and
   * `@local value = 0`. Here `local` is `StateRecord.local`, usually taken by
   * destructuring. The legacy signature is supported too.
   *
   * @example
   * ```ts
   * const { local } = StateRecord
   *
   * class Counter extends StateRecord {
   *   @local accessor count = 0
   * }
   * ```
   */
  export function local<This extends StateRecord, T>(
    target: ClassAccessorDecoratorTarget<This, T>,
    context: ClassAccessorDecoratorContext<This, T>
  ): ClassAccessorDecoratorResult<This, T>
  export function local<This extends StateRecord, T>(
    value: undefined,
    context: ClassFieldDecoratorContext<This, T>
  ): void | ((initialValue: T) => T)
  export function local(target: object, key: string | symbol): void
  export function local(...args: unknown[]): unknown {
    const context = args[1]
    if (isStandardContext(context)) {
      if (context.kind === "accessor") {
        return localAccessor(args[0] as ClassAccessorDecoratorTarget<StateRecord, unknown>, context as ClassAccessorDecoratorContext<StateRecord, unknown>)
      }
      if (context.kind === "field") {
        return localField(args[0] as undefined, context as ClassFieldDecoratorContext<StateRecord, unknown>)
      }

      throw new TypeError("@StateRecord.local can only decorate a field or an accessor")
    }

    return localLegacy(args[0] as object, args[1] as string | symbol)
  }

  /**
   * Mark a method as an action. The method body runs inside one batch, so several
   * field writes notify once, and every call is reported through `onAction`.
   *
   * @example
   * ```ts
   * const { local, action } = StateRecord
   *
   * class Counter extends StateRecord {
   *   @local accessor count = 0
   *
   *   @action increment() {
   *     this.count++
   *   }
   * }
   * ```
   */
  export function action<This extends StateRecord, Args extends unknown[], Result>(
    value: (this: This, ...args: Args) => Result,
    context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => Result>
  ): (this: This, ...args: Args) => Result
  export function action(target: object, key: string | symbol, descriptor: PropertyDescriptor): PropertyDescriptor
  export function action(...args: unknown[]): unknown {
    const context = args[1]
    if (isStandardContext(context)) {
      if (context.kind !== "method") throw new TypeError("@StateRecord.action can only decorate a method")

      const original = args[0] as (...args: unknown[]) => unknown
      const name = context.name

      return function (this: StateRecord, ...callArgs: unknown[]): unknown {
        const result = State.batch(() => original.apply(this, callArgs))
        this.emitAction({ name, args: callArgs })
        return result
      }
    }

    const descriptor = args[2] as PropertyDescriptor
    const original = descriptor.value as (...args: unknown[]) => unknown
    const key = args[1] as string | symbol

    descriptor.value = function (this: StateRecord, ...callArgs: unknown[]): unknown {
      const result = State.batch(() => original.apply(this, callArgs))
      this.emitAction({ name: key, args: callArgs })
      return result
    }

    return descriptor
  }
}
