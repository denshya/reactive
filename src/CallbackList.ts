export interface CallbackSlot {
  index: number
  active: boolean
}

const INLINE = -1

/**
 * Insertion-ordered callback storage.
 *
 * The first callback of an empty list lives in a field, so a list with one
 * callback has no arrays. Later callbacks go to one flat array.
 *
 * Removal blanks the slot and leaves a tombstone. Tombstones are compacted
 * after a dispatch or when they outnumber live callbacks, so the array stays
 * proportional to the working set. `tail` bounds the used range: the arrays
 * are never trimmed, so they do not grow again after they are emptied.
 * The same callback may be registered more than once; each registration is
 * removed independently.
 *
 * @internal
 */
export class CallbackList<T> {
  private first: ((value: T) => void) | undefined = undefined
  private callbacks: Array<((value: T) => void) | undefined> | null = null
  private slots: Array<CallbackSlot | undefined> | null = null
  private tail = 0
  private live = 0
  private dispatching = 0

  get size(): number { return this.live }

  add(callback: (value: T) => void, slot: CallbackSlot = { index: 0, active: true }): CallbackSlot {
    slot.active = true

    if (this.dispatching === 0) {
      this.compactIfNeeded()

      if (this.tail === 0 && this.first === undefined) {
        slot.index = INLINE
        this.first = callback
        this.live++
        return slot
      }
    }

    const callbacks = this.callbacks ??= []
    const slots = this.slots ??= []
    const index = this.tail++
    slot.index = index
    callbacks[index] = callback
    slots[index] = slot
    this.live++

    return slot
  }

  remove(slot: CallbackSlot): boolean {
    if (slot.active === false) return false

    slot.active = false
    if (slot.index === INLINE) this.first = undefined
    else this.callbacks![slot.index] = undefined
    this.live--

    if (this.dispatching === 0) this.compactIfNeeded()

    return true
  }

  /**
   * Calls every callback in order, including ones added meanwhile. A throwing callback does not stop
   * the others: errors are rethrown after all ran — one as is, several as an `AggregateError`.
   */
  dispatch(value: T): void {
    if (this.live === 0) return

    this.dispatching++

    let errors: unknown[] | null = null
    try {
      const first = this.first
      if (first !== undefined) {
        try { first(value) } catch (error) { (errors ??= []).push(error) }
      }

      const callbacks = this.callbacks
      if (callbacks !== null) {
        for (let index = 0; index < this.tail; index++) {
          const callback = callbacks[index]
          if (callback === undefined) continue
          try { callback(value) } catch (error) { (errors ??= []).push(error) }
        }
      }
    } finally {
      this.dispatching--
      if (this.dispatching === 0) this.compactIfNeeded()
    }
    if (errors !== null) throw CallbackList.failure(errors)
  }

  /** Dispatches without a value argument, for zero-payload events. Same guarantees as `dispatch`. */
  dispatchEmpty(): void {
    if (this.live === 0) return

    this.dispatching++

    let errors: unknown[] | null = null
    try {
      const first = this.first
      if (first !== undefined) {
        try { (first as () => void)() } catch (error) { (errors ??= []).push(error) }
      }

      const callbacks = this.callbacks
      if (callbacks !== null) {
        for (let index = 0; index < this.tail; index++) {
          const callback = callbacks[index]
          if (callback === undefined) continue
          try { (callback as () => void)() } catch (error) { (errors ??= []).push(error) }
        }
      }
    } finally {
      this.dispatching--
      if (this.dispatching === 0) this.compactIfNeeded()
    }
    if (errors !== null) throw CallbackList.failure(errors)
  }

  private static failure(errors: unknown[]): unknown {
    return errors.length === 1 ? errors[0] : new AggregateError(errors, "Several callbacks threw during one dispatch")
  }

  private compactIfNeeded(): void {
    const tail = this.tail
    if (tail === 0) return

    const callbacks = this.callbacks!
    const slots = this.slots!
    const live = this.first === undefined ? this.live : this.live - 1

    if (live === 0) {
      for (let index = 0; index < tail; index++) slots[index] = undefined
      this.tail = 0
      return
    }

    if (tail <= 32 || tail <= live * 2) return

    let write = 0

    for (let read = 0; read < tail; read++) {
      const callback = callbacks[read]
      if (callback === undefined) continue

      if (read !== write) callbacks[write] = callback

      const slot = slots[read]!
      slots[write] = slot
      slot.index = write
      write++
    }

    for (let index = write; index < tail; index++) {
      callbacks[index] = undefined
      slots[index] = undefined
    }
    this.tail = write
  }
}
