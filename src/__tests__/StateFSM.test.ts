import { describe, expect, it } from "bun:test"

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
})
