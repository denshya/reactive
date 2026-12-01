import { describe, expect, it } from "bun:test"

import { FlowModel } from "../FlowModel"
import { State } from "../state/State"


describe("FlowModel.Collection", () => {
  it("propagates observable properties into committed state", () => {
    class Model extends FlowModel<{ count: number }> {
      readonly count = new State(0)

      constructor(count = 0) {
        super({ count })
        this.count.set(count)
      }
    }

    const create = FlowModel.Collection(Model)
    const model = create(1)
    let commits = 0

    model[Symbol.subscribe](() => commits++)
    model.count.set(2)

    expect(model.get().count).toBe(2)
    expect(commits).toBe(1)
  })
})
