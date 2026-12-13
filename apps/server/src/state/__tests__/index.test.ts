import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Doc } from 'yjs'
import { getYDoc } from '@paotuan/syncserver'
import { GlobalStore } from '../index'
import { registerAndUpgradeConfig } from '../migrateConfig'

vi.mock('@paotuan/syncserver', () => ({ getYDoc: vi.fn() }))
vi.mock('../migrateUser', () => ({ migrateUser: vi.fn() }))
vi.mock('../migrateCard', () => ({ migrateCards: vi.fn(), upgradeCards: vi.fn() }))
vi.mock('../migrateCardLink', () => ({ migrateCardLink: vi.fn(), checkCardExist: vi.fn() }))
vi.mock('../migrateConfig', () => ({ migrateConfig: vi.fn(), registerAndUpgradeConfig: vi.fn() }))

const load = vi.mocked(getYDoc)
const loadSuccessfully: typeof getYDoc = (_name, onload) => {
  if (onload) queueMicrotask(onload)
  return new Doc()
}

let store: GlobalStore
beforeEach(async () => {
  load.mockImplementation(loadSuccessfully)
  store = new GlobalStore()
  await store.initGlobalState()
  vi.clearAllMocks()
})

describe('initGuildAndChannelState', () => {
  it('shares loading across concurrent requests for the same guild and channel', async () => {
    let finishGuild!: () => void
    let finishChannel!: () => void
    load.mockImplementation((name, onload) => {
      if (name === 'onebot_100') {
        finishGuild = onload!
      } else if (name === 'onebot_100_101') {
        finishChannel = onload!
      } else {
        return loadSuccessfully(name, onload)
      }
      return new Doc()
    })

    const initializations = [
      store.initGuildAndChannelState('onebot', '100', '101'),
      store.initGuildAndChannelState('onebot', '100', '101'),
      store.initGuildAndChannelState('onebot', '100', '102')
    ]

    expect(store.isInited('onebot_100')).toBe(false)
    expect(store.isInited('onebot_100_101')).toBe(false)
    expect(load.mock.calls.map(([name]) => name)).toEqual(['onebot_100', 'onebot_100_101', 'onebot_100_102'])

    finishGuild()
    finishChannel()
    await Promise.all(initializations)

    expect(store.isInited('onebot_100')).toBe(true)
    expect(store.isInited('onebot_100_101')).toBe(true)
    expect(store.isInited('onebot_100_102')).toBe(true)
    expect(registerAndUpgradeConfig).toHaveBeenCalledTimes(2)
  })

  it('retries a failed channel load while retaining initialized guild state', async () => {
    load.mockImplementationOnce(loadSuccessfully).mockImplementationOnce((_name, _onload, _gc, onError) => {
      queueMicrotask(() => onError?.(new Error('read failed')))
      return new Doc()
    })

    await expect(store.initGuildAndChannelState('onebot', '100', '101')).rejects.toThrow('read failed')
    expect(store.isInited('onebot_100_101')).toBe(false)

    await store.initGuildAndChannelState('onebot', '100', '101')
    expect(store.isInited('onebot_100_101')).toBe(true)
    expect(load.mock.calls.map(([name]) => name)).toEqual(['onebot_100', 'onebot_100_101', 'onebot_100_101'])
  })
})
