import { bench } from "benchik"

import { State } from "../src/state/State"
import { StateArray } from "../src/state/StateArray"
import { StateReconciler } from "../src/state/StateReconciler"

import { makeListeners, makeRows, noop, SIZES, type Row } from "./fixtures"

const thousand = Array.from({ length: 1_000 }, (_, index) => index)

await bench.untilCompiled()

{
  using g = bench.group("StateArray — construction")

  bench("empty", () => new StateArray<number>())
  bench("1,000 values", () => new StateArray(thousand))
  bench("from State", () => new StateArray(new State(thousand)))
}

bench("StateArray.push — 1,000 pushes", () => {
  const array = new StateArray<number>()
  for (let index = 0; index < 1_000; index++) array.push(index)
  return array
})

bench("StateArray — fresh 1,000 values + splice(500, 1)", () => new StateArray(thousand).splice(500, 1))

{
  using g = bench.group("StateArray.at — 1,000 values")
  const array = new StateArray(thousand)
  const index = new State(500)
  const defaultAt = array.at(index)
  const directAt = array.at(index, "direct")

  bench("default get", () => defaultAt.get())
  bench("direct get", () => directAt.get())
}

{
  using g = bench.group("StateArray.at — creation")
  const array = new StateArray(thousand)
  const index = new State(500)

  bench("default", () => array.at(index))
  bench("direct", () => array.at(index, "direct"))
}

{
  using g = bench.group("StateArray.at — reactive index propagation")
  const defaultIndex = new State(500)
  const directIndex = new State(500)
  const defaultAt = new StateArray(thousand).at(defaultIndex)
  const directAt = new StateArray(thousand).at(directIndex, "direct")

  defaultAt.subscribe(noop)
  directAt.subscribe(noop)

  bench("default", () => defaultIndex.set(value => value === 500 ? 501 : 500))
  bench("direct", () => directIndex.set(value => value === 500 ? 501 : 500))
}

for (const size of [100, 1_000] as const) {
  const rows = makeRows(size)
  const churned = rows.map((row, index) => index % 2 === 0 ? row : { ...row, id: row.id + size })

  const createScenario = (reconciler?: StateReconciler<Row>) => {
    const source = new StateArray(rows)
    if (reconciler != null) source.reconciler = reconciler
    source.map(row => row.id).subscribe(noop)
    return source
  }

  const plain = createScenario()
  const identity = createScenario(StateReconciler.IDENTITY)
  const custom = createScenario(new StateReconciler<Row>((left, right) => left.id === right.id))
  let plainFlip = false
  let identityFlip = false
  let customFlip = false

  {
    using g = bench.group(`StateArray.map — ${size} rows, stable`)

    bench("plain", () => plain.set(rows))
    bench("identity reconciler", () => identity.set(rows))
    bench("custom reconciler", () => custom.set(rows))
  }

  {
    using g = bench.group(`StateArray.map — ${size} rows, 50% churn`)

    bench("plain", () => {
      plainFlip = !plainFlip
      return plain.set(plainFlip ? churned : rows)
    })
    bench("identity reconciler", () => {
      identityFlip = !identityFlip
      return identity.set(identityFlip ? churned : rows)
    })
    bench("custom reconciler", () => {
      customFlip = !customFlip
      return custom.set(customFlip ? churned : rows)
    })
  }
}

{
  const source = new StateArray(thousand)
  const fork = source.to(values => values.length)

  fork.subscribe(noop)

  bench("StateArray.to — fork.get", () => fork.get())
}

bench("StateArray.to — fresh source + push propagation", () => {
  const source = new StateArray(thousand)
  const fork = source.to(values => values.length)
  fork.subscribe(noop)
  return source.push(0)
})

{
  using g = bench.group("StateArray.push — subscriber cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [1, 100, 1_000] as const) {
    const array = new StateArray<number>()
    for (const listener of makeListeners(count)) array.subscribe(listener)

    bench(`${count} subscriber${count === 1 ? "" : "s"}`, () => array.push(0))
  }
}

{
  using g = bench.group("StateArray — construction cost")
  g.labels &= ~bench.Label.Fastest

  for (const size of SIZES) {
    const values = Array.from({ length: size }, (_, index) => index)

    bench(`${size} values`, () => new StateArray(values))
  }
}

{
  using g = bench.group("StateArray — iteration cost")
  g.labels &= ~bench.Label.Fastest

  for (const size of SIZES) {
    const array = new StateArray(Array.from({ length: size }, (_, index) => index))

    bench(`${size} values`, () => {
      let total = 0
      for (const value of array) total += value
      return total
    })
  }
}
