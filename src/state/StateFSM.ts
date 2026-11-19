import { Emitter } from "@/Emitter"
import { ObservableGetter } from "@/Flow"
import { AccessorGet, Observable, ObservableOptions, Subscriptable } from "@/types"

import { State } from "./State"
import { StateOrPlain } from "./State.types"


type StateKey = keyof never
type StateOwner = ObservableOptions | { readonly signal: AbortSignal }

function isStateKey(value: unknown): value is StateKey {
  return typeof value === "string" || typeof value === "number" || typeof value === "symbol"
}

export class StateFSM<T extends StateKey> extends State<T> {
  /**
   * Creates a machine that follows `source`.
   *
   * The machine starts at the current value of `source` and updates when the
   * value changes. Assigning the same value again does not fire `when`.
   * The subscription starts immediately; pass an owner to release it.
   *
   * Other inputs behave like `State.from`.
   *
   * @example
   * ```ts
   * type SaveAtom = {
   *   status: "idle" | "pending" | "success" | "error"
   *   data: string | undefined
   *   error: Error | null
   * }
   *
   * const save = new State<SaveAtom>({ status: "idle", data: undefined, error: null })
   * const status = StateFSM.from(save.$.status)
   *
   * status.when("pending").subscribe(() => console.log("Loading."))
   * ```
   */
  static from<T extends StateKey>(source: State<T>, owner?: StateOwner): StateFSM<T>
  static from<T>(item: State<T>): State<T>
  static from<T>(item: AccessorGet<T>): State<T>
  static from<T>(item: ObservableGetter<T>): State<T>
  static from<T>(item: Observable<T> | Subscriptable<T>): State<T | undefined>
  static from<T>(item: StateOrPlain<T>): State<T>
  static from<T>(item: T): State<T>
  static from<T>(item: any, owner?: StateOwner): State<T> | StateFSM<any> {
    if (item instanceof State === false) return State.from(item)
    if (isStateKey(item.get()) === false) return State.from(item)

    const machine = new StateFSM<any>(item.get())

    item.subscribe(value => {
      if (Object.is(value, machine.get())) return

      machine.set(value)
    }, owner)

    return machine
  }

  private readonly events = new Emitter<Record<T, void>>()
  when(state: T): Subscriptable<void> { return this.events.when(state) }

  override set(newValue: T | ((current: T) => T)): void {
    super.set(newValue)
    this.events.dispatch(this.value)
  }
}
