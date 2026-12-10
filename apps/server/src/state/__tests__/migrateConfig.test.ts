import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { syncedStore } from '@syncedstore/core'
import { YChannelStateShape, YGlobalStateShape, type YChannelState, type YGlobalState } from '@paotuan/types'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs'

let configDir: string
let migrateConfig: typeof import('../migrateConfig')['migrateConfig']

vi.mock('../../utils', () => ({ resolveRootDir: () => configDir }))

beforeAll(async () => {
  configDir = mkdtempSync(join(tmpdir(), 'paotuan-legacy-config-'))
  const migration = await import('../migrateConfig')
  migrateConfig = migration.migrateConfig
})

afterAll(() => rmSync(configDir, { recursive: true, force: true }))

it.each([
  ['default', 'default.json'],
  ['onebot_100_101', 'onebot_100_101.json'],
  ['qqguild_200_201', '201.json']
] as const)('loads legacy config for %s only while the stored config is missing', (id, filename) => {
  const file = join(configDir, filename)
  writeFileSync(file, JSON.stringify({ defaultRoll: { expression: 'd7' } }))

  const getConfig = (doc: Doc) => id === 'default'
    ? (syncedStore(YGlobalStateShape, doc) as YGlobalState).defaultConfig
    : (syncedStore(YChannelStateShape, doc) as unknown as YChannelState).config
  const original = new Doc()
  const restored = new Doc()
  try {
    const config = getConfig(original)
    migrateConfig(config, id)
    expect(config.current.defaultRoll.expression).toBe('d7')

    config.current.defaultRoll.expression = 'd20'
    applyUpdate(restored, encodeStateAsUpdate(original))

    const stored = getConfig(restored)
    migrateConfig(stored, id)
    expect(stored.current.defaultRoll.expression).toBe('d20')
    expect(existsSync(file)).toBe(true)
  } finally {
    original.destroy()
    restored.destroy()
  }
})
