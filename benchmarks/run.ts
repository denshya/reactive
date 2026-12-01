import { readdir } from "node:fs/promises"
import path from "node:path"

const directory = import.meta.dir
const filters = process.argv.slice(2)
const files = (await readdir(directory))
  .filter(file => file.endsWith(".bench.ts"))
  .filter(file => filters.length === 0 || filters.some(filter => file.toLowerCase().includes(filter.toLowerCase())))
  .sort()

if (files.length === 0) {
  console.error(`No benchmark files matched: ${filters.join(" ") || "*"}`)
  process.exit(1)
}

let failed = false

for (const file of files) {
  console.log(`\n● ${file}`)

  const child = Bun.spawn([process.execPath, "--expose-gc", path.join(directory, file)], {
    cwd: path.resolve(directory, ".."),
    stdio: ["inherit", "inherit", "inherit"],
  })
  const code = await child.exited

  if (code !== 0) failed = true
}

process.exit(failed ? 1 : 0)
