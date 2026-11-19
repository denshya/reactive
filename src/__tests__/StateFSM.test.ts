import { describe, expect, it } from "bun:test"

import { State } from "../state/State"
import { StateFSM } from "../state/StateFSM"


describe("StateFSM", () => {
  it("should notify subscribers of the next state", () => {
    const state = new StateFSM<"idle" | "walking" | "running">("idle")
    const seen: string[] = []

    state.when("walking").subscribe(() => seen.push("walking"))
    state.when("running").subscribe(() => seen.push("running"))

    state.set("walking")
    state.set("running")
    state.set("idle")

    expect(seen).toEqual(["walking", "running"])
  })

  it("should expose a boolean state for the current value", () => {
    const state = new StateFSM<"idle" | "walking">("idle")
    const walking = state.is("walking")

    expect(walking.get()).toBe(false)

    state.set("walking")
    expect(walking.get()).toBe(true)

    state.set("idle")
    expect(walking.get()).toBe(false)
  })

  it("should derive values from the current state", () => {
    const state = new StateFSM<"idle" | "walking">("idle")
    const label = state.remap({ walking: "walking", default: "standing" })

    expect(label.get()).toBe("standing")

    state.set("walking")
    expect(label.get()).toBe("walking")
  })

  it("should follow a selected value from another state", () => {
    type Request = {
      status: "idle" | "pending" | "success"
      data: string | undefined
      error: Error | null
    }

    const request = new State<Request>({ status: "idle", data: undefined, error: null })
    const status = StateFSM.from(request.$.status)
    const seen: string[] = []

    status.when("pending").subscribe(() => seen.push("pending"))
    status.when("success").subscribe(() => seen.push("success"))

    expect(status.get()).toBe("idle")

    request.set({ status: "pending", data: undefined, error: null })
    request.set({ status: "pending", data: undefined, error: null })
    request.set({ status: "success", data: "done", error: null })

    expect(seen).toEqual(["pending", "success"])
    expect(status.get()).toBe("success")
  })

  it("should stop following the source when the owner aborts", () => {
    const source = new State(0)
    const controller = new AbortController()
    const parity = StateFSM.from(
      source.to(value => value % 2 === 0 ? "even" : "odd"),
      { signal: controller.signal },
    )

    source.set(1)
    expect(parity.get()).toBe("odd")

    controller.abort()
    source.set(2)
    expect(parity.get()).toBe("odd")
  })
})
