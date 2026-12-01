import { bench } from "benchik"

import { StateFSM } from "../src/state/StateFSM"

import { COUNTS, makeListeners, noop } from "./fixtures"

type Phase = "idle" | "running" | "done"

const next = (phase: Phase): Phase => phase === "running" ? "idle" : "running"

await bench.untilCompiled()

bench("StateFSM — construction", () => new StateFSM<Phase>("idle"))

{
  const state = new StateFSM<Phase>("idle")

  bench("StateFSM.get", () => state.get())
  bench("StateFSM.set", () => state.set(next))
}

{
  const state = new StateFSM<Phase>("idle")

  bench("StateFSM.when — subscribe + unsubscribe", () => state.when("running").subscribe(noop).unsubscribe())
}

{
  using g = bench.group("StateFSM.set — when listener cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const state = new StateFSM<Phase>("idle")
    for (const listener of makeListeners(count)) state.when("running").subscribe(listener)

    bench(`${count} listener${count === 1 ? "" : "s"}`, () => state.set(next))
  }
}

{
  using g = bench.group("StateFSM.set — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const state = new StateFSM<Phase>("idle")
    for (const listener of makeListeners(count)) state.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => state.set(next))
  }
}
