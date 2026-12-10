import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createWss, getPersistence, getYDoc, type Doc as YDoc } from '@paotuan/syncserver'

const { Doc, encodeStateAsUpdate }: typeof import('yjs') = createRequire(import.meta.url)('yjs')

it('reports a failed read and lets the next call load the persisted document', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'paotuan-persistence-'))
  const server = createWss({ persistenceDir: dir })
  const persistence = getPersistence()!.provider
  const saved = new Doc()
  try {
    saved.getMap('config').set('expression', 'd7')
    await persistence.storeUpdate('channel', encodeStateAsUpdate(saved))

    const read = vi.spyOn(persistence, 'getYDoc').mockResolvedValueOnce(null as unknown as YDoc)
    const loadChannel = () => new Promise<YDoc>((resolve, reject) => {
      const doc = getYDoc('channel', () => resolve(doc), undefined, reject)
    })

    await expect(loadChannel()).rejects.toThrow('Failed to read document: channel')
    const doc = await loadChannel()
    try {
      expect(doc.getMap('config').get('expression')).toBe('d7')
      expect(await loadChannel()).toBe(doc)
      expect(read).toHaveBeenCalledTimes(2)
    } finally {
      doc.destroy()
      read.mockRestore()
    }
  } finally {
    saved.destroy()
    server.close()
    await persistence.destroy()
    await rm(dir, { recursive: true, force: true })
  }
})
