import type { ICardData } from '@paotuan/card'
import type { IChannelConfig } from '@paotuan/config'
import type { IRiItem, IUser } from '../common'
import type { ISceneMap } from '../scene'

export interface YGlobalState {
  cards: Record<string, ICardData>
  sharedCardLinks: Record<string, Record<string, string>> // groupId => userId => cardId
  cardLinkGroups: Record<string, string> // channelUnionId => groupId
  scenes: Record<string, ISceneMap>
  defaultConfig: { current: IChannelConfig }
}

export interface YGuildState {
  users: Record<string, IUser>
}

export interface YChannelState {
  config: { current: IChannelConfig } // 需保证最外层 readonly
  cardLinkMap: Record<string, string> // userId => cardId
  ri: IRiItem[]
}

// https://syncedstore.org/docs/basics/installation#shape
export const YGlobalStateShape = Object.freeze({
  cards: {},
  sharedCardLinks: {},
  cardLinkGroups: {},
  scenes: {},
  defaultConfig: {}
})

export const YGuildStateShape = Object.freeze({
  users: {}
})

export const YChannelStateShape = Object.freeze({
  config: {},
  cardLinkMap: {},
  ri: []
})

export function resolveCardLinks(global: YGlobalState, channel: YChannelState, channelUnionId: string) {
  const groupId = global.cardLinkGroups[channelUnionId]
  return (groupId && global.sharedCardLinks[groupId]) || channel.cardLinkMap
}

export interface ICardSharingReq {
  groupId: string | null
  add: { guildId: string, channelId: string }[]
  remove: string[] // channelUnionId，允许移除暂未上线的频道
}
