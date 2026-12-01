import { bench } from "benchik"

import { OffsetMap } from "../src/OffsetMap"

await bench.untilCompiled()

{
  using g = bench.group("OffsetMap.set — key presence")
  const key = {}
  const context = g.fresh(() => {
    const empty = new OffsetMap<object, number>()
    const filled = new OffsetMap<object, number>()

    filled.set(key, 0)

    return { empty, filled }
  })

  bench("new key", () => context.empty.set(key, 1))
  bench("existing key", () => context.filled.set(key, 1))
}

{
  using g = bench.group("OffsetMap — fill cost")
  g.labels &= ~bench.Label.Fastest

  for (const size of [1_000, 10_000] as const) {
    const keys = Array.from({ length: size }, () => ({}))

    bench(`${size} keys`, () => {
      const map = new OffsetMap<object, number>()
      for (const key of keys) map.set(key, 1)
      return map
    })
  }
}

{
  const map = new OffsetMap<object, number>()

  for (let index = 0; index < 1_000; index++) map.set({}, index)

  bench("OffsetMap.size", () => map.size)
}
