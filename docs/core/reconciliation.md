---
sidebar_position: 3
---

# Reconciliation

List rendering needs stable identity. When a row survives an update, its view and DOM should survive too. `StateReconciler` gives `StateArray.map` that behavior.

```ts
import { StateArray, StateReconciler } from "@denshya/reactive"

const rows = new StateArray<Row>([])

rows.reconciler = StateReconciler.IDENTITY

const views = rows.map(row => createRowView(row))
```

## How it works

Without a reconciler, `map` runs the predicate for every item on every update.

With a reconciler, the mapper compares each previous item with the next one. Items that are equal keep the value produced earlier. Different items run the predicate again.

## Equality

`StateReconciler.IDENTITY` uses strict equality. This is the common case for arrays of stable model objects.

For domain identity, pass a function:

```ts
rows.reconciler = new StateReconciler((previous, next) => previous.id === next.id)
```

The equality should behave like an equivalence. It must be reflexive, symmetric and independent of position.

## Purity requirement

The predicate runs at most once per surviving item. It must be pure with respect to the equality.

If `equals` says two items are the same, the predicate must produce the same result for both. Otherwise an old value survives for a new item.

## Chained derivations

The strategy propagates to mapped children. Chaining `map` keeps reconciliation across the whole derivation:

```ts
rows.reconciler = StateReconciler.IDENTITY

const names = rows.map(row => row.model)
const views = names.map(name => createLabel(name))
```

## Cache lifetime

Identity reconciliation keeps object keys in a `WeakMap` and primitive keys in a `Map`. Mapped object keys are not retained by the cache after the array stops using them. Primitive entries are pruned when the array shrinks.

## Where it matters

`StateArray.map` is usually paired with a rendering layer. Tama, the DOM rendering library from Denshya, uses `StateReconciler` to keep DOM nodes of surviving rows. Any consumer that keys views by item identity can use the same hook.
