import { bench } from "benchik"

import { Batcher } from "../src/Batch"
import { Messager, Notifier } from "../src/Messages"

import { COUNTS, makeListeners, noop } from "./fixtures"

await bench.untilCompiled()

bench("Messager — construction", () => new Messager<number>())

{
  const messager = new Messager<number>()
  const controller = new AbortController()
  controller.abort()

  bench("Messager — subscribe + unsubscribe", () => messager.subscribe(noop).unsubscribe())
  bench("Messager — subscribe aborted + unsubscribe", () => messager.subscribe(noop, { signal: controller.signal }).unsubscribe())
  bench("Messager — subscribe + unsubscribe with onEmpty", () => {
    const fresh = new Messager<number>()
    fresh.onEmpty = noop
    return fresh.subscribe(noop).unsubscribe()
  })
}

{
  using g = bench.group("Messager.dispatch — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const messager = new Messager<number>()
    for (const listener of makeListeners(count)) messager.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => messager.dispatch(1))
  }
}

{
  using g = bench.group("Messager.dispatch — subscriber cost in batch")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const messager = new Messager<number>()
    for (const listener of makeListeners(count)) messager.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => Batcher.batch(() => messager.dispatch(1)))
  }
}

{
  const notifier = new Notifier()

  notifier.subscribe(noop)

  bench("Notifier — dispatch", () => notifier.dispatch())
}
