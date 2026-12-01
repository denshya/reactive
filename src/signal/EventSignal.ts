import { holdAmbient } from "@/ambient"
import { Messager } from "@/Messages"
import { Signal } from "@/signal/Signal"
import { ObservableOptions, Subscriptable, Unsubscribe } from "@/types"
import { RefReadonly } from "@/ValueReference"

export class EventSignal<T> implements RefReadonly<T>, Subscriptable<T> {
  protected messager: Messager<T> = new Messager<T>
  protected value: T

  get current(): T { return this.value }

  constructor(initialValue: T) { this.value = initialValue }

  get(): T { return this.value }
  set(newValue: T | ((current: T) => T)): void {
    if (typeof newValue === "function") {
      const value = (newValue as Function)(this.value)

      this.value = value
      this.messager.dispatch(value)
    } else {
      const value = newValue

      this.value = value
      this.messager.dispatch(value)
    }
  }

  subscribe(next: (value: T) => void, options?: ObservableOptions): Unsubscribe {
    return holdAmbient(this, next, options, false)
      ?? this.messager.subscribe(next, { signal: options?.signal ?? Signal.ownership.current })
  }

  protected toJSON(): T { return this.value }
  protected valueOf(): T { return this.value }
}