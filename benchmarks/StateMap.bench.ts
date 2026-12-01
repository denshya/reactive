import { bench } from "benchik"

import { State } from "../src/state/State"
import { StateMap } from "../src/state/StateMap"

import { COUNTS, makeEntries, makeListeners, makeRecord, makeRows, noop, SIZES } from "./fixtures"

await bench.untilCompiled()

for (const size of SIZES) {
  using g = bench.group(`StateMap — construction (${size})`)
  const entries = makeEntries(size)
  const record = makeRecord(size)

  bench("entries", () => new StateMap(entries))
  bench("record", () => StateMap.fromJSON(record))
  bench("fromIterable", () => StateMap.fromIterable(makeRows(size)))
}

{
  const map = new StateMap(makeEntries(1_000))

  bench("StateMap.get", () => map.get(500))
  bench("StateMap.has", () => map.has(500))
  bench("StateMap.size", () => map.size)
  bench("StateMap — iteration", () => {
    let total = 0
    for (const [key] of map) total += key
    return total
  })
}

{
  using g = bench.group("StateMap — write")
  const context = g.fresh(() => ({
    existing: new StateMap(makeEntries(1_000)),
    empty: new StateMap<number, number>(),
  }))

  bench("set existing", () => context.existing.set(0, -1))
  bench("set new", () => context.empty.set(0, 1))
}

{
  using g = bench.group("StateMap.delete — 1,000 values")
  const context = g.fresh(() => ({ map: new StateMap(makeEntries(1_000)) }))

  bench("hit", () => context.map.delete(500))
  bench("miss", () => context.map.delete(-1))
}

{
  using g = bench.group("StateMap.clear")
  const context = g.fresh(() => ({
    full: new StateMap(makeEntries(1_000)),
    empty: new StateMap<number, number>(),
  }))

  bench("1,000 values", () => context.full.clear())
  bench("empty", () => context.empty.clear())
}

{
  using g = bench.group("StateMap.set — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of COUNTS) {
    const map = new StateMap(makeEntries(1_000))
    for (const listener of makeListeners(count)) map.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => map.set(0, -1))
  }
}

{
  const map = new StateMap([["a", 1], ["b", 2]] as Array<[string, number]>)
  const key = new State<string>("a")
  const value = map.get$(key)

  value.subscribe(noop)

  bench("StateMap.get$ — get", () => value.get())
  bench("StateMap.get$ — map.set propagation", () => map.set("a", value.get()! + 1))
  bench("StateMap.get$ — key.set propagation", () => key.set(current => current === "a" ? "b" : "a"))
}

{
  const map = new StateMap<number, number>()
  const entries: Array<[number, number]> = Array.from({ length: 100 }, (_, index) => [index, index])

  bench("StateMap.set — 100 entries", () => map.set(entries))
}
