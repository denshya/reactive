import { bench } from "benchik"

import { State } from "../src/state/State"

import { COUNTS, makeListeners, noop } from "./fixtures"

const objectValue = { foo: { bar: [-11, 2, 3] }, test1: 123, test2: 123 }

await bench.untilCompiled()

{
  using g = bench.group("State — construction")
  const source = new State(42)
  const observable = { subscribe: (callback: (value: number) => void) => source.subscribe(callback) }

  bench("number", () => new State(0))
  bench("object", () => new State(objectValue))
  bench("from plain", () => State.from(0))
  bench("from State", () => State.from(source))
  bench("from getter", () => State.from({ get: () => 42, subscribe: observable.subscribe }))
  bench("from observable", () => State.from(observable))
}

{
  using g = bench.group("State — read")
  const state = new State(42)

  bench("get", () => state.get())
  bench("current", () => state.current)
}

{
  using g = bench.group("State — write")
  const state = new State(0)

  bench("set value", () => state.set(1))
  bench("set updater", () => state.set(value => value + 1))
}

{
  const state = new State(42)

  bench("State.use outside capture", () => state.use())
}

{
  using g = bench.group("State.set — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const state = new State(0)
    for (const listener of makeListeners(count)) state.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => state.set(value => value + 1))
  }
}

{
  using g = bench.group("State — subscription")
  const state = new State(0)

  bench("subscribe + unsubscribe", () => state.subscribe(noop).unsubscribe())
  bench("subscribeImmediate + unsubscribe", () => state.subscribeImmediate(noop).unsubscribe())
  bench("readonly subscribe + unsubscribe", () => state.readonly.subscribe(noop).unsubscribe())
}

{
  const state = new State(0)

  bench("State.readonly.get", () => state.readonly.get())
  bench("State.writeonly.set", () => state.writeonly.set(1))
}

bench("State.to — creation", () => new State(0).to(value => value * 2))

{
  const source = new State(0)
  const fork = source.to(value => value * 2)

  fork.subscribe(noop)

  bench("State.to — fork.get", () => fork.get())
  bench("State.to — source.set", () => source.set(value => value + 1))
}

{
  using g = bench.group("State.is — derived read")
  const source = new State(1)
  const other = new State(1)
  const isValue = source.is(1)
  const isState = source.is(other)
  const isPredicate = source.is(value => value === 1)

  bench("is(value).get", () => isValue.get())
  bench("is(state).get", () => isState.get())
  bench("is(predicate).get", () => isPredicate.get())
}

{
  const source = new State(1)
  const other = new State(1)

  source.is(1).subscribe(noop)
  source.is(other).subscribe(noop)
  source.is(value => value === 1).subscribe(noop)

  bench("State.is — propagation", () => source.set(value => -value))
}

{
  using g = bench.group("State.combine — get cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [2, 10, 100] as const) {
    const states = Array.from({ length: count }, (_, index) => new State(index))
    const sum = State.combine(states, (...values) => values.reduce((total, value) => total + value, 0))

    sum.subscribe(noop)

    bench(`${count} sources`, () => sum.get())
  }
}

{
  using g = bench.group("State.combine — source.set cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [2, 10, 100] as const) {
    const states = Array.from({ length: count }, (_, index) => new State(index))
    const sum = State.combine(states, (...values) => values.reduce((total, value) => total + value, 0))

    sum.subscribe(noop)

    bench(`${count} sources`, () => states[0].set(value => value + 1))
  }
}

{
  const states = [new State(1), new State(2), new State(3)]
  const collected = State.collect(states)

  collected.subscribe(noop)

  bench("State.collect — array get", () => collected.get())
  bench("State.collect — array source.set", () => states[0].set(value => value + 1))
}

{
  const record = { a: new State(1), b: new State(2) }
  const collected = State.collect(record)

  collected.subscribe(noop)

  bench("State.collect — record get", () => collected.get())
  bench("State.collect — record source.set", () => record.a.set(value => value + 1))
}

{
  const a = new State(1)
  const b = new State(2)
  const sum = State.capture(() => a.use() + b.use())

  sum.subscribe(noop)

  bench("State.capture — get", () => sum.get())
  bench("State.capture — source.set", () => a.set(value => value + 1))
}

{
  const name = new State("A")
  const text = State.f`Hello ${name}`

  text.subscribe(noop)

  bench("State.f — get", () => text.get())
  bench("State.f — source.set", () => name.set(value => value === "A" ? "B" : "A"))
}
