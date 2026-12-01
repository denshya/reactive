import { bench } from "benchik"

import { Batcher } from "../src/Batch"
import { ClosureSignal } from "../src/signal/ClosureSignal"

await bench.untilCompiled()

{
  using g = bench.group("ClosureSignal.State — read")
  const state = new ClosureSignal.State(0)

  bench("get", () => state.get())
  bench("current", () => state.current)
}

{
  const state = new ClosureSignal.State(0)

  bench("ClosureSignal.State — set", () => state.set(1))
}

bench("ClosureSignal.Computed — construction", () => new ClosureSignal.Computed(() => 1))

{
  using g = bench.group("ClosureSignal.Computed — read")
  const computed = new ClosureSignal.Computed(() => 1)

  bench("get", () => computed.get())
  bench("current", () => computed.current)
}

{
  using g = bench.group("ClosureSignal.Computed — dependency read cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [1, 10, 100] as const) {
    const dependencies = Array.from({ length: count }, () => new ClosureSignal.State(0))
    const computed = new ClosureSignal.Computed(() => {
      let total = 0
      for (const dependency of dependencies) total += dependency.get()
      return total
    })

    bench(`${count} dependenc${count === 1 ? "y" : "ies"}`, () => computed.get())
  }
}

{
  using g = bench.group("ClosureSignal.Computed — dependency propagation cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [1, 10, 100] as const) {
    const dependencies = Array.from({ length: count }, () => new ClosureSignal.State(0))
    new ClosureSignal.Computed(() => {
      let total = 0
      for (const dependency of dependencies) total += dependency.get()
      return total
    })

    bench(`${count} dependenc${count === 1 ? "y" : "ies"}`, () => dependencies[0].set(value => value + 1))
  }
}

{
  using g = bench.group("ClosureSignal.Computed — update coalescing")
  const dependencies = Array.from({ length: 10 }, () => new ClosureSignal.State(0))

  new ClosureSignal.Computed(() => {
    let total = 0
    for (const dependency of dependencies) total += dependency.get()
    return total
  })

  bench("10 sequential updates", () => {
    for (const dependency of dependencies) dependency.set(value => value + 1)
  })
  bench("10 batched updates", () => Batcher.batch(() => {
    for (const dependency of dependencies) dependency.set(value => value + 1)
  }))
}
