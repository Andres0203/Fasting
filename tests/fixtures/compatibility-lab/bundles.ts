import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, symlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'vite'

export const firstRepositories = '332be812e5e84e07b3a913bb5ec09abc2e62c14b'
export const firstMigrations = '46cd7905ffcd3e65704ad2a702c7615eeb7c4351'
const root = resolve(import.meta.dirname, '../../..')

export async function browserBundle(entry: string, name: string) {
  const output = await build({
    configFile: false,
    logLevel: 'error',
    build: { lib: { entry, name, formats: ['iife'] }, write: false },
  })
  const chunk = [output].flat().flatMap(file => 'output' in file ? file.output : [])
    .find(file => file.type === 'chunk' && file.isEntry)
  if (!chunk || chunk.type !== 'chunk') throw new Error('Missing compatibility lab browser bundle')
  return chunk.code
}

export async function historicalBundle(revision: string) {
  const scratch = await mkdtemp(join(root, 'node_modules/.ritmo-lab-'))
  try {
    const archive = execFileSync('git', ['archive', revision, 'apps/fasting/src'], { cwd: root })
    execFileSync('tar', ['-x', '-C', scratch], { input: archive })
    await symlink(join(root, 'node_modules'), join(scratch, 'node_modules'), 'dir')
    return await browserBundle(join(scratch, 'apps/fasting/src/data/databases/local.ts'), 'HistoricalRitmo')
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
