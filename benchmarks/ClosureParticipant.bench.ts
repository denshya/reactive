import { bench } from "benchik"

import { ClosureCaptor, ClosureParticipant } from "../src/signal/ClosureSignal"

import { noop } from "./fixtures"

function withCaptor<T>(captor: ClosureCaptor, callback: () => T): T {
  ClosureCaptor.subscribers.push(captor)
  try {
    return callback()
  } finally {
    ClosureCaptor.subscribers.pop()
  }
}

await bench.untilCompiled()

{
  const participant = new ClosureParticipant()

  bench("ClosureParticipant.attach — no captor", () => participant.attach())
}

{
  const captor = new ClosureCaptor(noop)
  const participant = new ClosureParticipant()

  withCaptor(captor, () => {
    bench("ClosureParticipant.attach — active captor", () => participant.attach())
  })
}

{
  using g = bench.group("ClosureParticipant.dispatch — dependency cost")
  g.labels &= ~bench.Label.Fastest

  for (const count of [1, 10, 100] as const) {
    let captures = 0
    let participant!: ClosureParticipant
    const captors = Array.from({ length: count }, () => new ClosureCaptor(() => {
      captures++
      participant.attach()
    }))
    participant = new ClosureParticipant()

    for (const captor of captors) withCaptor(captor, () => participant.attach())

    bench(`${count} dependenc${count === 1 ? "y" : "ies"}`, () => {
      participant.dispatch()
      return captures
    })
  }
}

{
  let captures = 0
  let participant!: ClosureParticipant
  const captor = new ClosureCaptor(() => {
    captures++
    participant.attach()
  })
  participant = new ClosureParticipant()

  bench("ClosureParticipant — attach and dispatch", () => {
    withCaptor(captor, () => participant.attach())
    participant.dispatch()
    return captures
  })
}
