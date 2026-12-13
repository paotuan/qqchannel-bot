import type { ChannelUnionId, GuildUnionId } from '../adapter/utils'
import { syncedStore } from '@syncedstore/core'
import {
  YChannelState,
  YChannelStateShape,
  YGlobalState,
  YGlobalStateShape,
  YGuildState,
  YGuildStateShape
} from '@paotuan/types'
import { Platform } from '@paotuan/config'
import { getYDoc, type Doc } from '@paotuan/syncserver'
import { migrateUser } from './migrateUser'
import { migrateCards, upgradeCards } from './migrateCard'
import { checkCardExist, migrateCardLink } from './migrateCardLink'
import { migrateConfig, registerAndUpgradeConfig } from './migrateConfig'
import { dump } from './dump'

// todo move to @paotuan/types
const GlobalDocName = 'global'

function migrateLegacyCollection(doc: Doc, collection: 'users' | 'cardLinkMap', migrate: () => boolean) {
  // A restored Yjs map still exists after all entries have been deleted.
  if (doc.share.has(collection)) return
  const migrations = doc.getMap<boolean>('legacyMigrations')
  if (migrations.get(collection)) return

  doc.transact(() => {
    if (migrate()) migrations.set(collection, true)
  })
}

/**
 * Synced store container
 */
export class GlobalStore {
  // 层级多，搞注入太麻烦，简单点直接单例吧
  static Instance = new GlobalStore()

  // global state
  private _globalState: YGlobalState | undefined

  async initGlobalState() {
    if (this._globalState) {
      console.warn('globalState is already inited')
      return
    }
    await this.initState(GlobalDocName, doc => {
      const state = syncedStore(YGlobalStateShape, doc) as YGlobalState
      migrateCards(state)
      migrateConfig(state.defaultConfig, 'default')
      upgradeCards(state)
      for (const links of Object.values(state.sharedCardLinks)) checkCardExist(links, state.cards)
      for (const [channel, group] of Object.entries(state.cardLinkGroups)) {
        if (!state.sharedCardLinks[group]) delete state.cardLinkGroups[channel]
      }
      registerAndUpgradeConfig(state.defaultConfig, 'default')
      this._globalState = state
    })
  }

  get globalState() {
    if (!this._globalState) {
      throw new Error('globalState not inited!')
    }
    return this._globalState
  }

  // guild state
  private guildState = new Map<GuildUnionId, YGuildState>()

  // channel state
  private channelState = new Map<ChannelUnionId, YChannelState>()
  private pendingStates = new Map<string, Promise<void>>()

  private initState(docName: string, initialize: (doc: Doc) => void) {
    let pending = this.pendingStates.get(docName)
    if (!pending) {
      const loaded = new Promise<Doc>((resolve, reject) => {
        const doc = getYDoc(docName, () => resolve(doc), undefined, reject)
      })
      pending = loaded.then(initialize).finally(() => this.pendingStates.delete(docName))
      this.pendingStates.set(docName, pending)
    }
    return pending
  }

  async initGuildAndChannelState(platform: Platform, guildId: string, channelId: string) {
    const guildUnionId: GuildUnionId = `${platform}_${guildId}`
    const channelUnionId: ChannelUnionId = `${guildUnionId}_${channelId}`
    const promises: Promise<void>[] = []
    // setup guild
    if (!this.guildState.has(guildUnionId)) {
      promises.push(this.initState(guildUnionId, doc => {
        const state = syncedStore(YGuildStateShape, doc) as YGuildState
        migrateLegacyCollection(doc, 'users', () => migrateUser(state, guildUnionId))
        this.guildState.set(guildUnionId, state)
      }))
    }
    // setup channel
    if (!this.channelState.has(channelUnionId)) {
      promises.push(this.initState(channelUnionId, doc => {
        const state = syncedStore(YChannelStateShape, doc) as unknown as YChannelState
        migrateLegacyCollection(doc, 'cardLinkMap', () => migrateCardLink(state, channelUnionId))
        migrateConfig(state.config, channelUnionId)
        checkCardExist(state.cardLinkMap, this.globalState.cards)
        registerAndUpgradeConfig(state.config, channelUnionId)
        this.channelState.set(channelUnionId, state)
      }))
    }
    await Promise.all(promises)
  }

  guild(guildUnionId: GuildUnionId) {
    return this.guildState.get(guildUnionId)
  }

  channel(channelUnionId: ChannelUnionId) {
    const state = this.channelState.get(channelUnionId)
    if (!state) {
      throw new Error(channelUnionId + ' not inited!')
    }
    return state
  }

  isInited(roomname: string) {
    if (!roomname) {
      return false
    }
    if (roomname === GlobalDocName) {
      return !!this._globalState
    }
    return !!(this.guildState.get(roomname as GuildUnionId) || this.channelState.get(roomname as ChannelUnionId))
  }

  get activeChannels() {
    return Array.from(this.channelState.keys())
  }

  async dump() {
    try {
      const filename = await dump()
      console.log('数据库导出成功：', filename)
      return filename
    } catch (e) {
      console.error('数据库导出失败', e)
      return false
    }
  }
}
