import { bench } from "benchik"

import { Batcher } from "../src/Batch"
import { State } from "../src/state/State"

import { makeListeners, noop } from "./fixtures"

const inline = (flush: () => void) => flush()

await bench.untilCompiled()

bench("Batcher.batch — empty", () => Batcher.batch(() => { }))

{
  using g = bench.group("Batcher.batch — write cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [1, 10, 100] as const) {
    const states = Array.from({ length: count }, () => new State(0))

    bench(`${count} state write${count === 1 ? "" : "s"}`, () => Batcher.batch(() => {
      for (const state of states) state.set(value => value + 1)
    }))
  }
}

{
  const state = new State(0)

  bench("Batcher.batch — 10 nested batches", () => Batcher.batch(() => {
    for (let index = 0; index < 10; index++) {
      Batcher.batch(() => state.set(value => value + 1))
    }
  }))
}

{
  using g = bench.group("Batcher.enqueue")
  const sameKey = {}
  const keys = Array.from({ length: 100 }, () => ({}))

  bench("same key × 100", () => Batcher.batch(() => {
    for (let index = 0; index < 100; index++) Batcher.enqueue(sameKey, noop)
  }))
  bench("100 distinct keys", () => Batcher.batch(() => {
    for (const key of keys) Batcher.enqueue(key, noop)
  }))
}

{
  const state = new State(0)

  bench("Batcher.batch — inline scheduler", () => Batcher.batch(() => state.set(value => value + 1), inline))
}

{
  const state = new State(0)

  bench("Batcher.isBatching — outside batch", () => Batcher.isBatching())
  bench("Batcher.isBatching — inside batch", () => Batcher.batch(() => Batcher.isBatching()))
}

for (const count of [1, 100, 1_000] as const) {
  using g = bench.group(`Batcher — notification compression (${count} subscriber${count === 1 ? "" : "s"})`)
  const state = new State(0)

  for (const listener of makeListeners(count)) state.subscribe(listener)

  bench("100 direct writes", () => {
    for (let index = 0; index < 100; index++) state.set(value => value + 1)
  })
  bench("100 batched writes", () => Batcher.batch(() => {
    for (let index = 0; index < 100; index++) state.set(value => value + 1)
  }))
}
