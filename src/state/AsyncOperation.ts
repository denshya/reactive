import { State } from "./State"
import { StateFSM } from "./StateFSM"

export type AsyncOperationStatus = "idle" | "pending" | "success" | "error"

export interface AsyncOperationRunOptions {
  /** Cancel the current run before starting a new one. Defaults to true. */
  replace?: boolean
  /** Keep the previous data when a run fails. Defaults to true. */
  keepData?: boolean
}

export class OperationCancelledError extends Error {
  constructor(message = "Operation cancelled") {
    super(message)
    this.name = "OperationCancelledError"
  }
}

/** One-off async work with a single status source. */
export class AsyncOperation<T, E = Error> implements Disposable {
  readonly status: StateFSM<AsyncOperationStatus> = new StateFSM<AsyncOperationStatus>("idle")
  readonly data: State<T | undefined> = new State<T | undefined>(undefined)
  readonly error: State<E | null> = new State<E | null>(null)

  private controller: AbortController | null = null
  private running: Promise<T> | null = null
  private generation = 0
  private disposed = false

  run(
    task: (signal: AbortSignal) => Promise<T>,
    options: AsyncOperationRunOptions = {},
  ): Promise<T> {
    if (this.disposed) return Promise.reject(new OperationCancelledError("Operation disposed"))

    if (this.running != null) {
      if (options.replace === false) return this.running
      this.cancel(new OperationCancelledError("Operation replaced"))
    }

    const generation = ++this.generation
    const controller = new AbortController
    this.controller = controller

    State.batch(() => {
      this.status.set("pending")
      this.error.set(null)
    })

    let running!: Promise<T>
    running = (async () => {
      try {
        let taskPromise: Promise<T>
        try {
          taskPromise = task(controller.signal)
        } catch (error) {
          taskPromise = Promise.reject(error)
        }

        const value = await this.settle(taskPromise, controller.signal)
        if (generation !== this.generation) {
          throw controller.signal.reason ?? new OperationCancelledError("Operation superseded")
        }

        State.batch(() => {
          this.data.set(value)
          this.error.set(null)
          this.status.set("success")
        })

        return value
      } catch (error) {
        if (generation !== this.generation) {
          throw controller.signal.reason ?? error
        }

        if (controller.signal.aborted) {
          State.batch(() => {
            this.error.set(null)
            this.status.set("idle")
          })
          throw controller.signal.reason ?? error
        }

        const reason = error instanceof Error ? error : new Error(String(error))
        State.batch(() => {
          if (options.keepData === false) this.data.set(undefined)
          this.error.set(reason as E)
          this.status.set("error")
        })
        throw error
      } finally {
        if (this.controller === controller) this.controller = null
        if (this.running === running) this.running = null
      }
    })()

    this.running = running
    return running
  }

  cancel(reason: Error = new OperationCancelledError()): void {
    const controller = this.controller
    if (controller == null) return

    this.controller = null
    this.generation++
    controller.abort(reason)

    State.batch(() => {
      this.error.set(null)
      this.status.set("idle")
    })
  }

  reset(): void {
    this.cancel(new OperationCancelledError("Operation reset"))
    State.batch(() => {
      this.data.set(undefined)
      this.error.set(null)
      this.status.set("idle")
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancel(new OperationCancelledError("Operation disposed"))
  }

  [Symbol.dispose](): void {
    this.dispose()
  }

  private settle<U>(promise: Promise<U>, signal: AbortSignal): Promise<U> {
    if (signal.aborted) return Promise.reject(signal.reason)

    return new Promise<U>((resolve, reject) => {
      const onAbort = () => reject(signal.reason)

      signal.addEventListener("abort", onAbort, { once: true })

      promise.then(value => {
        signal.removeEventListener("abort", onAbort)
        resolve(value)
      }, error => {
        signal.removeEventListener("abort", onAbort)
        reject(error)
      })
    })
  }
}
