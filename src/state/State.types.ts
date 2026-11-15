import { ExtractGetable, ObservableGetter } from "@/Flow"
import { ObservableLike } from "@/types"


export type StateLike<T> = ObservableGetter<T> | ObservableLike<T>
export type StateOrPlain<T> = T | StateLike<T>

/** A table that maps values of a state to replacements. */
export type RemapCases<T> = Partial<Record<Extract<T, PropertyKey>, unknown>> & {
  /** Used when the value has no own entry in the table. */
  default?: unknown
}

/** Rejects table entries that are neither a value of the state nor `default`. */
export type RemapExact<T, Cases> = Record<Exclude<keyof Cases, Extract<T, PropertyKey> | "default">, never>

/** Resolves the output of a `State.remap` table, including the identity fallback. */
export type RemapResult<T, Cases extends RemapCases<T>> =
  | ExtractGetable<Cases[keyof Cases]>
  | ("default" extends keyof Cases ? never : Exclude<T, keyof Cases>)
