import { CallbackList, type CallbackSlot } from "./CallbackList"
import { Subscriptable, Unsubscribe } from "./types"

type EventArgs<T> = [T] extends [never] ? [] : [T] extends [void] ? [] : [T]

interface EmitterSubscription {
  list: CallbackList<any>
  slot: CallbackSlot
}

export class Emitter<EventMap extends Record<EventName, unknown>, EventName extends keyof EventMap = keyof EventMap> {
  private callbacks: Partial<Record<keyof never, CallbackList<any>>> = {}
  private callbacksAny = new CallbackList<this>()

  private on<Event extends keyof EventMap>(event: Event, callback: (value: EventMap[Event]) => void): EmitterSubscription {
    let list = this.callbacks[event]
    if (list == null) {
      list = new CallbackList
      this.callbacks[event] = list
    }

    return { list, slot: list.add(callback) }
  }
  private off(subscription: EmitterSubscription): void {
    subscription.list.remove(subscription.slot)
  }

  public once<Event extends keyof EventMap>(event: Event, callback: (value: EventMap[Event]) => void): void {
    let subscription!: EmitterSubscription

    subscription = this.on(event, value => {
      callback(value)
      this.off(subscription)
    })
  }
  public until<Event extends keyof EventMap>(event: Event, timeout: number = 15 * 1000): Promise<EventMap[Event]> {
    return new Promise((resolve, reject) => {
      const timeoutId = setTimeout(() => reject(new Error(`Time's out awaiting event "${event.toString()}"`)), timeout)

      this.once(event, value => {
        resolve(value)
        clearTimeout(timeoutId)
      })
    })
  }

  public dispatch<Event extends keyof EventMap>(event: Event, ...payload: EventArgs<EventMap[Event]>): void {
    const callbacks = this.callbacks[event] as CallbackList<(value: EventMap[Event]) => void> | undefined

    if (payload.length === 0) callbacks?.dispatchEmpty()
    else callbacks?.dispatch(payload[0] as EventMap[Event])

    this.callbacksAny.dispatch(this)
  }
  public when<Event extends keyof EventMap>(event: Event): Subscriptable<EventMap[Event]> {
    return {
      subscribe: (next?: (value: EventMap[Event]) => void) => {
        const subscription = this.on(event, value => next?.(value))

        return { unsubscribe: () => this.off(subscription) }
      }
    }
  }

  public subscribe(next: (value: this) => void): Unsubscribe {
    const slot = this.callbacksAny.add(next)
    return { unsubscribe: () => void this.callbacksAny.remove(slot) }
  }

  protected toJSON(): void { }
}
