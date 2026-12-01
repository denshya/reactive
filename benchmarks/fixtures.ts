export interface Row {
  id: number
  name: string
  active: boolean
  score: number
}

export const COUNTS = [1, 10, 100, 1_000] as const
export const SIZES = [100, 1_000, 10_000] as const

export function noop(): void { }

export function makeListeners(count: number): Array<() => void> {
  return Array.from({ length: count }, () => () => { })
}

export function makeRows(size: number): Row[] {
  return Array.from({ length: size }, (_, index) => ({
    id: index,
    name: `row-${index}`,
    active: index % 2 === 0,
    score: index * 3,
  }))
}

export function makeEntries(size: number): Array<[number, Row]> {
  return makeRows(size).map(row => [row.id, row])
}

export function makeRecord(size: number): Record<string, Row> {
  const record: Record<string, Row> = {}
  for (const row of makeRows(size)) record[String(row.id)] = row
  return record
}
