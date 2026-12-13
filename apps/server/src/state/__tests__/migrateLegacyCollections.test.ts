import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CardProto } from '@paotuan/card'
import { CardProvider } from '@paotuan/dicecore'
import { getYDoc } from '@paotuan/syncserver'
import { YGuildStateShape, type YGuildState } from '@paotuan/types'
import { syncedStore } from '@syncedstore/core'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs'
import type { WsClient } from '../../app/wsclient'
import type { Wss } from '../../app/wss'

let dataDir: string
let GlobalStore: typeof import('../index')['GlobalStore']
const docs = new Map<string, Doc>()
const saved = new Map<string, Uint8Array>()
const guildId = '200'
const channelId = '201'
const guildDocName = 'qqguild_200'
const channelDocName = 'qqguild_200_201'
const user = { id: 'u1', name: 'Legacy name', avatar: '', isBot: false, deleted: false }
const legacyLinks = { '201': { u1: 'Legacy card' }, '202': { u1: 'Current card' } }

vi.mock('@paotuan/syncserver', () => ({ getYDoc: vi.fn() }))
vi.mock('../../adapter/utils', () => ({
  getChannelUnionId: (platform: string, guild: string, channel: string) => `${platform}_${guild}_${channel}`
}))
vi.mock('../../utils', () => ({ resolveRootDir: (dir: string) => join(dataDir, dir) }))

beforeAll(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'paotuan-legacy-collections-'))
  mkdirSync(join(dataDir, 'user'))
  mkdirSync(join(dataDir, 'cards'))
  const state = await import('../index')
  GlobalStore = state.GlobalStore
})

const writeLegacy = (users: (typeof user)[], links: Record<string, Record<string, string>>) => {
  writeFileSync(join(dataDir, 'user', '200.json'), JSON.stringify({ list: users }))
  writeFileSync(join(dataDir, 'cards', '__link.json'), JSON.stringify(links))
}

beforeEach(() => {
  vi.mocked(getYDoc).mockImplementation((name, onload) => {
    const doc = new Doc()
    const update = saved.get(name)
    if (update) applyUpdate(doc, update)
    docs.set(name, doc)
    if (onload) queueMicrotask(onload)
    return doc
  })
  writeLegacy([user], legacyLinks)
})

afterEach(() => {
  CardProvider.setRegisterCardHook(null)
  docs.forEach(doc => doc.destroy())
  docs.clear()
  saved.clear()
})

afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

async function initialize() {
  const store = new GlobalStore()
  GlobalStore.Instance = store
  await store.initGlobalState()
  for (const name of ['Legacy card', 'Current card']) {
    store.globalState.cards[name] = { ...structuredClone(CardProto.general), name }
  }
  await store.initGuildAndChannelState('qqguild', guildId, channelId)
  return store
}

it.each(['populated', 'cleared'])('uses previously persisted %s collections', async mode => {
  writeLegacy([user, { ...user, id: 'u2' }], { ...legacyLinks, '201': { u1: 'Legacy card', u2: 'Legacy card' } })
  const guild = new Doc()
  const channel = new Doc()
  const { users } = syncedStore(YGuildStateShape, guild) as YGuildState
  const links = channel.getMap('cardLinkMap')
  users.u1 = { ...user, name: 'Current name' }
  links.set('u1', 'Current card')
  if (mode === 'cleared') {
    delete users.u1
    links.delete('u1')
  }
  saved.set(guildDocName, encodeStateAsUpdate(guild))
  saved.set(channelDocName, encodeStateAsUpdate(channel))
  guild.destroy()
  channel.destroy()

  const store = await initialize()
  const storedUsers = store.guild(guildDocName)!.users
  const storedLinks = store.channel(channelDocName).cardLinkMap
  expect(storedUsers.u1?.name).toBe(mode === 'cleared' ? undefined : 'Current name')
  expect(storedLinks.u1).toBe(mode === 'cleared' ? undefined : 'Current card')
  expect(storedUsers.u2).toBeUndefined()
  expect(storedLinks.u2).toBeUndefined()
})

it('imports missing legacy collections and keeps the shared link file available to other channels', async () => {
  const store = await initialize()
  expect(store.guild(guildDocName)?.users.u1?.name).toBe('Legacy name')
  expect(store.channel(channelDocName).cardLinkMap.u1).toBe('Legacy card')

  await store.initGuildAndChannelState('qqguild', guildId, '202')
  expect(store.channel('qqguild_200_202').cardLinkMap.u1).toBe('Current card')
  expect(JSON.parse(readFileSync(join(dataDir, 'cards', '__link.json'), 'utf8'))).toEqual(legacyLinks)
})

it('remembers a successful empty migration across reloads', async () => {
  writeLegacy([], { '201': {} })
  await initialize()
  docs.forEach((doc, name) => {
    saved.set(name, encodeStateAsUpdate(doc))
    doc.destroy()
  })
  docs.clear()

  writeLegacy([user], legacyLinks)
  const store = await initialize()
  expect(Object.keys(store.guild(guildDocName)!.users)).toEqual([])
  expect(Object.keys(store.channel(channelDocName).cardLinkMap)).toEqual([])
})

const other = 'qqguild_300_301'
const target = { guildId: '300', channelId: '301' }
function client(id: string) {
  return {
    listenToChannelUnionId: id,
    bot: { platform: 'qqguild', guilds: { findChannel: () => true } }
  } as unknown as WsClient
}

it('shares a copy across guilds, persists changes and restores independent links on exit', async () => {
  const { CardManager } = await import('../../service/card')
  let store = await initialize()
  const cards = new CardManager({} as Wss)
  const create = { groupId: null, add: [target], remove: [] }
  expect(cards.updateSharing(client(channelDocName), create)).toBeUndefined()
  const groupId = store.globalState.cardLinkGroups[other]
  expect(groupId).toBeTruthy()
  await store.initGuildAndChannelState('qqguild', '300', '301')
  await store.initGuildAndChannelState('qqguild', guildId, '202')
  expect(cards.getLinkMap(other).u1).toBe('Legacy card')
  expect(cards.updateSharing(client('qqguild_200_202'), create)).toBeTruthy()
  expect(cards.getLinkMap('qqguild_200_202').u1).toBe('Current card')
  const third = { guildId, channelId: '202' }
  expect(cards.updateSharing(client(other), { groupId, add: [third], remove: [] })).toBeUndefined()
  expect(cards.getLinkMap('qqguild_200_202').u1).toBe('Legacy card')
  expect(cards.updateSharing(client(other), { groupId, add: [], remove: ['qqguild_200_202'] })).toBeUndefined()
  expect(cards.getLinkMap('qqguild_200_202').u1).toBe('Current card')
  cards.linkCard(other, 'Legacy card')
  expect(cards.getLinkMap(channelDocName).u1).toBeUndefined()
  cards.linkCard(other, 'Current card', 'u1')
  expect(cards.getCard(channelDocName, 'u1')?.name).toBe('Current card')
  expect(cards.getLinkMap(channelDocName).u1).toBe('Current card')
  expect(store.channel(channelDocName).cardLinkMap.u1).toBe('Legacy card')
  docs.forEach((doc, name) => {
    saved.set(name, encodeStateAsUpdate(doc))
    doc.destroy()
  })
  docs.clear()
  store = await initialize()
  expect(cards.getLinkMap(channelDocName).u1).toBe('Current card')
  expect(cards.updateSharing(client(channelDocName), { groupId, add: [], remove: [channelDocName] })).toBeUndefined()
  expect(cards.getLinkMap(channelDocName).u1).toBe('Legacy card')
  await store.initGuildAndChannelState('qqguild', '300', '301')
  expect(cards.getLinkMap(other).u1).toBe('Current card')
  expect(cards.updateSharing(client(other), { groupId, add: [], remove: [other] })).toBeUndefined()
  expect(cards.getLinkMap(other).u1).toBeUndefined()
  expect(store.globalState.sharedCardLinks[groupId]).toBeUndefined()
})

it('deletes links from hidden local maps and shared groups without active channels', async () => {
  const { CardManager } = await import('../../service/card')
  const store = await initialize()
  const cards = new CardManager({} as Wss)
  cards.updateSharing(client(channelDocName), { groupId: null, add: [target], remove: [] })
  store.globalState.sharedCardLinks.inactive = { u2: 'Legacy card' }
  cards.deleteCard(client(channelDocName), { cardName: 'Legacy card' })
  expect(cards.getLinkMap(channelDocName).u1).toBeUndefined()
  expect(store.channel(channelDocName).cardLinkMap.u1).toBeUndefined()
  expect(store.globalState.sharedCardLinks.inactive.u2).toBeUndefined()
})
