import { bench } from "benchik"

import { FlowModel } from "../src/FlowModel"
import { State } from "../src/state/State"

import { COUNTS, makeListeners, noop } from "./fixtures"

class Model extends FlowModel<{ count: number }> {
  readonly count = new State(0)

  constructor(count = 0) {
    super({ count })
    this.count.set(count)
  }
}

const createModel = FlowModel.Collection(Model)

await bench.untilCompiled()

{
  using g = bench.group("FlowModel — construction")
  bench("plain", () => new Model(0))
  bench("Collection wrapper", () => createModel(0))
}

{
  const model = new Model(0)

  bench("FlowModel.get", () => model.get())
  bench("FlowModel — property get", () => model.count.get())
}

{
  using g = bench.group("FlowModel.commit — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const model = new Model(0)
    for (const listener of makeListeners(count)) model[Symbol.subscribe](listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => model.commit())
  }
}

{
  using g = bench.group("FlowModel.Collection — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const model = createModel(0)
    for (const listener of makeListeners(count)) model[Symbol.subscribe](listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => model.count.set(value => value + 1))
  }
}
