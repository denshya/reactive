import { bench } from "benchik"

import { Batcher } from "../src/Batch"
import { ClosureCaptor } from "../src/signal/ClosureSignal"
import { Signal } from "../src/signal/Signal"

await bench.untilCompiled()

{
  using g = bench.group("ClosureCaptor.capture — dependency cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [0, 1, 10, 100] as const) {
    const dependencies = Array.from({ length: count }, () => new Signal(0))
    const captor = new ClosureCaptor(() => {
      for (const dependency of dependencies) dependency.use()
    })

    bench(`${count} dependenc${count === 1 ? "y" : "ies"}`, () => captor.capture())
  }
}

{
  const dependency = new Signal(0)
  const inner = new ClosureCaptor(() => dependency.use())
  const outer = new ClosureCaptor(() => {
    dependency.use()
    inner.capture()
  })

  bench("ClosureCaptor — nested capture", () => outer.capture())
}

{
  using g = bench.group("ClosureCaptor.captureBatched")
  const dependency = new Signal(0)
  const captor = new ClosureCaptor(() => dependency.use())

  bench("direct capture", () => captor.capture())
  bench("inside batch", () => Batcher.batch(() => captor.captureBatched()))
}

{
  const dependency = new Signal(0)
  const captor = new ClosureCaptor(() => dependency.use())

  bench("ClosureCaptor — capture + dispose", () => {
    captor.capture()
    ClosureCaptor.dispose(captor)
  })
}
