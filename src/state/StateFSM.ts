import { ObservableGetter } from "@/Flow"
import { Messager } from "@/Messages"
import { AccessorGet, Observable, ObservableOptions, Subscriptable } from "@/types"

import { State } from "./State"
import { StateOrPlain } from "./State.types"


type StateOwner = ObservableOptions | { readonly signal: AbortSignal }
type StateSource<T> =
  | StateOrPlain<T>
  | AccessorGet<T>
  | ObservableGetter<T>
  | Observable<T>
  | Subscriptable<T>

export class StateFSM<T> extends State<T> {
  /**
   * Creates a machine that follows `source`.
   *
   * The machine starts at the current value of `source` and updates when the
   * value changes. Assigning the same value again does not fire `when`.
   * The subscription starts immediately; pass an owner to release it.
   *
   * A value that is not a state is converted with `State.from` first.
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
  static from<T>(item: StateSource<T>, owner?: StateOwner): StateFSM<T> {
    const source = (item instanceof State ? item : State.from(item as any)) as State<T>
    const machine = new StateFSM<T>(source.get())

    source.subscribe(value => {
      if (Object.is(value, machine.get())) return

      machine.set(value)
    }, owner)

    return machine
  }

  private readonly events = new Map<T, Messager<void>>()

  when(state: T): Subscriptable<void> {
    let events = this.events.get(state)

    if (events == null) {
      events = new Messager<void>()
      this.events.set(state, events)
    }

    return events
  }

  override set(newValue: T | ((current: T) => T)): void {
    super.set(newValue)
    this.events.get(this.value)?.dispatch()
  }
}
