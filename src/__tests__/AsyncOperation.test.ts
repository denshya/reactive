import { describe, expect, it } from "bun:test"

import { AsyncOperation, OperationCancelledError } from "../state/AsyncOperation"


describe("AsyncOperation", () => {
  it("moves through pending to success", async () => {
    const operation = new AsyncOperation<number>()
    const result = Promise.withResolvers<number>()

    expect(operation.status.get()).toBe("idle")

    const running = operation.run(() => result.promise)
    expect(operation.status.get()).toBe("pending")

    result.resolve(42)
    await expect(running).resolves.toBe(42)

    expect(operation.status.get()).toBe("success")
    expect(operation.data.get()).toBe(42)
    expect(operation.error.get()).toBeNull()
  })

  it("moves through pending to error", async () => {
    const operation = new AsyncOperation<number>()
    const reason = new Error("failed")

    await expect(operation.run(async () => {
      throw reason
    })).rejects.toBe(reason)

    expect(operation.status.get()).toBe("error")
    expect(operation.data.get()).toBeUndefined()
    expect(operation.error.get()).toBe(reason)
  })

  it("handles a task that throws synchronously", async () => {
    const operation = new AsyncOperation<number>()
    const reason = new Error("sync failure")

    await expect(operation.run(() => {
      throw reason
    })).rejects.toBe(reason)

    expect(operation.status.get()).toBe("error")
    expect(operation.error.get()).toBe(reason)
  })

  it("uses the constructor factory", async () => {
    const operation = new AsyncOperation<number>(async () => 1)

    await expect(operation.run()).resolves.toBe(1)
    expect(operation.data.get()).toBe(1)
  })

  it("lets a run factory override the constructor factory", async () => {
    const operation = new AsyncOperation<number>(async () => 1)

    await expect(operation.run(async () => 2)).resolves.toBe(2)
    expect(operation.data.get()).toBe(2)
  })

  it("requires a task when neither factory is provided", async () => {
    const operation = new AsyncOperation<number>()

    await expect(operation.run()).rejects.toThrow("requires a task")
    expect(operation.status.get()).toBe("idle")
  })

  it("cancels the active run with the given reason", async () => {
    const operation = new AsyncOperation<number>()
    const result = Promise.withResolvers<number>()
    const reason = new Error("stop")

    const running = operation.run(() => result.promise)
    const rejection = running.catch(error => error)

    operation.cancel(reason)

    await expect(rejection).resolves.toBe(reason)
    expect(operation.status.get()).toBe("idle")
    expect(operation.error.get()).toBeNull()
  })

  it("replaces the active run", async () => {
    const operation = new AsyncOperation<number>()
    const first = Promise.withResolvers<number>()
    const second = Promise.withResolvers<number>()
    let calls = 0

    const firstRun = operation.run(() => {
      calls++
      return first.promise
    })
    const firstRejection = firstRun.catch(error => error)

    const secondRun = operation.run(() => {
      calls++
      return second.promise
    })

    expect(calls).toBe(2)
    await expect(firstRejection).resolves.toBeInstanceOf(OperationCancelledError)

    second.resolve(2)
    await expect(secondRun).resolves.toBe(2)
    expect(operation.data.get()).toBe(2)
  })

  it("reuses the operation after a successful run", async () => {
    let value = 1
    const operation = new AsyncOperation<number>(async () => value)

    await expect(operation.run()).resolves.toBe(1)

    value = 2
    await expect(operation.run()).resolves.toBe(2)

    expect(operation.status.get()).toBe("success")
    expect(operation.data.get()).toBe(2)
  })

  it("reuses the operation after a failed run", async () => {
    let attempts = 0
    const operation = new AsyncOperation<number>(async () => {
      attempts++
      if (attempts === 1) throw new Error("failed")
      return attempts
    })

    await expect(operation.run()).rejects.toThrow("failed")
    expect(operation.status.get()).toBe("error")

    await expect(operation.run()).resolves.toBe(2)
    expect(operation.status.get()).toBe("success")
    expect(operation.data.get()).toBe(2)
  })

  it("allows a new run after cancellation", async () => {
    const operation = new AsyncOperation<number>()
    const result = Promise.withResolvers<number>()
    const reason = new Error("stop")

    const running = operation.run(() => result.promise)
    const rejection = running.catch(error => error)

    operation.cancel(reason)
    await expect(rejection).resolves.toBe(reason)

    await expect(operation.run(async () => 3)).resolves.toBe(3)
    expect(operation.status.get()).toBe("success")
  })

  it("disposes the active run and rejects future runs", async () => {
    const operation = new AsyncOperation<number>()
    const result = Promise.withResolvers<number>()
    const running = operation.run(() => result.promise)
    const rejection = running.catch(error => error)

    operation.dispose()

    await expect(rejection).resolves.toBeInstanceOf(OperationCancelledError)
    await expect(operation.run(async () => 1)).rejects.toBeInstanceOf(OperationCancelledError)
    operation.dispose()
  })

  it("supports explicit disposal with using", async () => {
    let operation!: AsyncOperation<number>

    {
      using scoped = operation = new AsyncOperation<number>(async () => 1)
      expect(scoped).toBe(operation)
    }

    await expect(operation.run()).rejects.toBeInstanceOf(OperationCancelledError)
  })

  it("exposes status as a state machine", async () => {
    const operation = new AsyncOperation<number>()
    const pending = operation.status.is("pending")

    expect(pending.get()).toBe(false)

    await operation.run(async () => 1)

    expect(pending.get()).toBe(false)
    expect(operation.status.get()).toBe("success")
    expect(operation.status.remap({ success: "done", default: "other" }).get()).toBe("done")
  })

  it("resets data, error and status", () => {
    const operation = new AsyncOperation<number>()

    operation.data.set(1)
    operation.error.set(new Error("failed"))
    operation.status.set("error")
    operation.reset()

    expect(operation.status.get()).toBe("idle")
    expect(operation.data.get()).toBeUndefined()
    expect(operation.error.get()).toBeNull()
  })
})
