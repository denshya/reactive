import { bench } from "benchik"

import { State } from "../src/state/State"
import { ClosureCaptor } from "../src/signal/ClosureSignal"
import { Signal } from "../src/signal/Signal"

import { noop } from "./fixtures"

await bench.untilCompiled()

bench("Signal — construction with number", () => new Signal(0))
bench("Signal — construction with object", () => new Signal({ value: 0 }))

{
  using g = bench.group("Signal — read")
  const signal = new Signal(0)

  bench("get", () => signal.get())
  bench("current", () => signal.current)
}

{
  using g = bench.group("Signal — write")
  const signal = new Signal(0)

  bench("set value", () => signal.set(1))
  bench("set updater", () => signal.set(value => value + 1))
}

{
  using g = bench.group("Signal — subscription")
  const signal = new Signal(0)

  bench("subscribe + unsubscribe", () => signal.subscribe(noop).unsubscribe())
  bench("Symbol.subscribe + unsubscribe", () => signal[Symbol.subscribe](noop).unsubscribe())
}

{
  using g = bench.group("Signal.get")
  const state = new State(42)
  const ref = { current: 42 }
  const observable = { get: () => 42, subscribe: (callback: (value: number) => void) => state.subscribe(callback) }

  bench("plain", () => Signal.get(42))
  bench("function", () => Signal.get(() => 42))
  bench("Ref", () => Signal.get(ref))
  bench("State", () => Signal.get(state))
  bench("observable getter", () => Signal.get(observable))
}

{
  using g = bench.group("Signal.subscribe")
  const state = new State(0)
  const observable = { get: () => 0, subscribe: (callback: (value: number) => void) => state.subscribe(callback) }
  const controller = new AbortController()
  controller.abort()

  bench("State", () => Signal.subscribe(state, noop).unsubscribe())
  bench("observable getter", () => Signal.subscribe(observable, noop).unsubscribe())
  bench("aborted signal", () => Signal.subscribe(state, noop, { signal: controller.signal }).unsubscribe())
}

{
  using g = bench.group("Signal.use — dependency cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [1, 10, 100] as const) {
    const dependencies = Array.from({ length: count }, () => new Signal(0))
    const captor = new ClosureCaptor(() => {
      for (const dependency of dependencies) dependency.use()
    })

    bench(`${count} dependenc${count === 1 ? "y" : "ies"}`, () => captor.capture())
  }
}

{
  const state = new State(0)
  const captor = new ClosureCaptor(() => state.use())

  bench("Signal.use — State capture", () => captor.capture())
}
