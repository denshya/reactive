import { bench } from "benchik"

import { EventSignal } from "../src/signal/EventSignal"

import { COUNTS, makeListeners, noop } from "./fixtures"

await bench.untilCompiled()

bench("EventSignal — construction with number", () => new EventSignal(0))
bench("EventSignal — construction with object", () => new EventSignal({ value: 0 }))

{
  using g = bench.group("EventSignal — read")
  const signal = new EventSignal(0)

  bench("get", () => signal.get())
  bench("current", () => signal.current)
}

{
  using g = bench.group("EventSignal — write")
  const signal = new EventSignal(0)

  bench("set value", () => signal.set(1))
  bench("set updater", () => signal.set(value => value + 1))
}

{
  const signal = new EventSignal(0)

  bench("EventSignal — subscribe + unsubscribe", () => signal.subscribe(noop).unsubscribe())
}

{
  using g = bench.group("EventSignal.set — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const signal = new EventSignal(0)
    for (const listener of makeListeners(count)) signal.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => signal.set(value => value + 1))
  }
}
