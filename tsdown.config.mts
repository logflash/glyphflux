import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'tsdown'

// Include the compiler and resolved dependencies, independent of checkout path and EOL.
const revision = createHash('sha256')
const root = fileURLToPath(new URL('.', import.meta.url))
const files = readdirSync(root + 'src', {recursive: true, encoding:'utf8'})
  .map(name => name.replaceAll('\\', '/'))
  .filter(name => name.endsWith('.ts') && !name.startsWith('__tests__/'))
  .sort()
for (const name of ['pnpm-lock.yaml', ...files.map(name => 'src/' + name)]) {
  revision.update(name).update('\0').update(readFileSync(root + name, 'utf8').replaceAll('\r\n', '\n')).update('\0')
}
const entries = [
  'src/index.ts',
  'src/compiler/index.ts',
  'src/sdf-runtime/index.ts',
  'src/worker.ts',
  'src/build/index.ts',
  'src/cli.ts',
]

export default defineConfig({
  entry: entries,
  define: { GLYPHFLUX_OUTLINE_REVISION: JSON.stringify(revision.digest('hex')) },
  format: ['esm'],
  target: 'es2022',
  dts: true,
  clean: true,
})
