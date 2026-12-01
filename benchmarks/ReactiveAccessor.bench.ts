import { bench } from "benchik"

import { State } from "../src/state/State"

const objectValue = { foo: { bar: [-11, 2, 3] }, test1: 123, test2: 123 }

await bench.untilCompiled()

bench("ReactiveAccessor — cold $", () => new State(objectValue).$)
bench("ReactiveAccessor — cold property", () => new State(objectValue).$.test1)
bench("ReactiveAccessor — cold deep property", () => new State(objectValue).$.foo.$.bar)

{
  const state = new State(objectValue)
  const test1 = state.$.test1
  const deep = state.$.foo.$.bar

  bench("ReactiveAccessor — cached proxy", () => state.$)
  bench("ReactiveAccessor — cached property", () => state.$.test1)
  bench("ReactiveAccessor — cached deep property", () => state.$.foo.$.bar)
  bench("ReactiveAccessor — property.get", () => test1.get())
  bench("ReactiveAccessor — deep.get", () => deep.get())
}

{
  const state = new State(objectValue)
  const test1 = state.$.test1
  const bar = state.$.foo.$.bar

  bench("ReactiveAccessor — property.set", () => test1.set(456))
  bench("ReactiveAccessor — deep.set", () => bar.set([1, 2, 3]))
}

bench("ReactiveAccessor — fresh state + method call", () => new State([1, 2, 3]).$.includes(2))

{
  const source = new State(objectValue)
  const property = source.$.test1

  property.subscribe(() => { })

  bench("ReactiveAccessor — propagation", () => source.set({ ...objectValue, test1: Math.random() }))
}
