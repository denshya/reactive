import { bench } from "benchik"

import { Emitter } from "../src/Emitter"

import { COUNTS, makeListeners, noop } from "./fixtures"

type EventMap = { ping: number }
type Events = Emitter<EventMap>

await bench.untilCompiled()

bench("Emitter — construction", () => new Emitter<EventMap>())

{
  using g = bench.group("Emitter.dispatch — listener cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const emitter: Events = new Emitter<EventMap>()
    for (const listener of makeListeners(count)) emitter.when("ping").subscribe(listener)

    bench(`${count} listener${count === 1 ? "" : "s"}`, () => emitter.dispatch("ping", 1))
  }
}

{
  using g = bench.group("Emitter.dispatch — any listener cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const emitter: Events = new Emitter<EventMap>()
    for (const listener of makeListeners(count)) emitter.subscribe(listener)

    bench(`${count} listener${count === 1 ? "" : "s"}`, () => emitter.dispatch("ping", 1))
  }
}

{
  const emitter: Events = new Emitter<EventMap>()

  bench("Emitter.when — subscribe + unsubscribe", () => emitter.when("ping").subscribe(noop).unsubscribe())
  bench("Emitter.subscribe — any listener subscribe + unsubscribe", () => emitter.subscribe(noop).unsubscribe())
}

bench("Emitter.once — once + dispatch", () => {
  const emitter: Events = new Emitter<EventMap>()
  emitter.once("ping", noop)
  return emitter.dispatch("ping", 1)
})

{
  using g = bench.group("Emitter.dispatch — listener kind")
  const eventOnly: Events = new Emitter<EventMap>()
  const anyOnly: Events = new Emitter<EventMap>()
  const mixed: Events = new Emitter<EventMap>()

  for (const listener of makeListeners(10)) eventOnly.when("ping").subscribe(listener)
  for (const listener of makeListeners(10)) anyOnly.subscribe(listener)

  for (const listener of makeListeners(10)) mixed.when("ping").subscribe(listener)
  for (const listener of makeListeners(10)) mixed.subscribe(listener)

  bench("10 event listeners", () => eventOnly.dispatch("ping", 1))
  bench("10 any listeners", () => anyOnly.dispatch("ping", 1))
  bench("10 + 10 mixed listeners", () => mixed.dispatch("ping", 1))
}
