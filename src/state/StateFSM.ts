import { Emitter } from "@/Emitter"
import { ObservableOptions, Subscriptable } from "@/types"

import { State } from "./State"


type StateKey = keyof never
type StateOwner = ObservableOptions | { readonly signal: AbortSignal }

export class StateFSM<T extends StateKey> extends State<T> {
  /**
   * Creates a machine that follows `source`.
   *
   * The machine starts at the current value of `source` and updates when the
   * value changes. Assigning the same value again does not fire `when`.
   * The subscription starts immediately; pass an owner to release it.
   *
   * @example
   * ```ts
   * const request = new State<
   *   { status: "idle" } |
   *   { status: "pending" } |
   *   { status: "success"; data: string }
   * >({ status: "idle" })
   *
   * const status = StateFSM.follow(request.to(value => value.status))
   *
   * status.when("pending").subscribe(() => console.log("Loading."))
   * ```
   */
  static follow<T extends StateKey>(source: State<T>, owner?: StateOwner): StateFSM<T> {
    const machine = new StateFSM<T>(source.get())

    source.subscribe(value => {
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
