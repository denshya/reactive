# Benchmarks

Each exported class has one `.bench.ts` file. Files are standalone and run in separate processes so JIT and GC state do not leak between classes.

## Setup

`benchik` is a dev dependency. `bun install` is enough.

```bash
bun install
```

## Run

```bash
bun run bench
bun run bench State StateArray
```

Run a single file directly:

```bash
bun --expose-gc benchmarks/State.bench.ts
```

## Conventions

- Import the class under test from `../src`.
- Call `await bench.untilCompiled()` once before the first group.
- Keep fixtures and subscriptions outside measured callbacks.
- Use `g.fresh()` for mutating collections.
- Use `g.assert` when a benchmark also validates behavior.
- Use `g.gc` and `g.memory` only in allocation-focused groups.
- Return a meaningful value from every callback.

## Reading results

Results are machine-local. Do not treat a single run as a regression gate. Check the spread marker, repeat noisy runs, and compare the minimum or use `bench.agg.min`.

```bash
taskset -c 3 bun run bench
```
