import { bench } from "benchik"

import { StateBoolean } from "../src/state/StateBoolean"

import { COUNTS, makeListeners, noop } from "./fixtures"

await bench.untilCompiled()

bench("StateBoolean — construction with false", () => new StateBoolean(false))
bench("StateBoolean — construction with true", () => new StateBoolean(true))

{
  using g = bench.group("StateBoolean — write")
  const state = new StateBoolean(false)

  bench("set", () => state.set(true))
  bench("toggle", () => state.toggle())
}

{
  const state = new StateBoolean(false)
  const negated = state.negated

  negated.subscribe(noop)

  bench("StateBoolean.negated — get", () => negated.get())
  bench("StateBoolean.negated — toggle propagation", () => state.toggle())
}

bench("StateBoolean.negated — creation", () => new StateBoolean(false).negated)

{
  using g = bench.group("StateBoolean.toggle — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const state = new StateBoolean(false)
    for (const listener of makeListeners(count)) state.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => state.toggle())
  }
}
