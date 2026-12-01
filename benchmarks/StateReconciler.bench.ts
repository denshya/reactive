import { bench } from "benchik"

import { StateReconciler, createReconciledDerivation } from "../src/state/StateReconciler"

import { makeRows, SIZES } from "./fixtures"

type Row = ReturnType<typeof makeRows>[number]

function makeChurned(rows: Row[]) {
  return rows.map((row, index) => index % 2 === 0 ? row : { ...row, id: row.id + rows.length })
}

await bench.untilCompiled()

for (const size of [100, 1_000] as const) {
  const rows = makeRows(size)
  const churned = makeChurned(rows)
  const customReconciler = new StateReconciler<Row>((left, right) => left.id === right.id)
  const identity = createReconciledDerivation(StateReconciler.IDENTITY, row => row.id)
  const custom = createReconciledDerivation(customReconciler, row => row.id)
  let identityFlip = false
  let customFlip = false

  identity(rows)
  custom(rows)

  {
    using g = bench.group(`StateReconciler — stable (${size} rows)`)

    bench("identity", () => identity(rows))
    bench("custom equality", () => custom(rows))
  }

  {
    using g = bench.group(`StateReconciler — 50% churn (${size} rows)`)

    bench("identity", () => {
      identityFlip = !identityFlip
      return identity(identityFlip ? churned : rows)
    })
    bench("custom equality", () => {
      customFlip = !customFlip
      return custom(customFlip ? churned : rows)
    })
  }

  {
    using g = bench.group(`StateReconciler — cold (${size} rows)`)

    bench("identity", () => createReconciledDerivation(StateReconciler.IDENTITY, row => row.id)(rows))
    bench("custom equality", () => createReconciledDerivation(customReconciler, row => row.id)(rows))
  }
}

{
  const size = SIZES[2]
  const rows = makeRows(size)
  const churned = makeChurned(rows)
  const identity = createReconciledDerivation(StateReconciler.IDENTITY, row => row.id)
  let flip = false

  identity(rows)

  bench(`StateReconciler.IDENTITY — stable (${size} rows)`, () => identity(rows))
  bench(`StateReconciler.IDENTITY — 50% churn (${size} rows)`, () => {
    flip = !flip
    return identity(flip ? churned : rows)
  })
  bench(`StateReconciler.IDENTITY — cold (${size} rows)`, () => createReconciledDerivation(StateReconciler.IDENTITY, row => row.id)(rows))
}

{
  using g = bench.group("StateReconciler.equals")
  const identity = StateReconciler.IDENTITY
  const custom = new StateReconciler<{ id: number }>((left, right) => left.id === right.id)
  const left = { id: 1 }
  const right = { id: 1 }

  bench("identity", () => identity.equals(left, right))
  bench("custom", () => custom.equals(left, right))
}
